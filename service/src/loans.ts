import { Buffer } from 'buffer';
import { PublicKey, type AccountInfo } from '@solana/web3.js';
import { z } from 'zod';
import { ClientError, ReturnDeskClient, type Config, type Loan } from './generated/chain-client.js';
import { ServiceError } from './contract.js';
import { DEVNET_GENESIS, confirmDevnetGenesis, devnetRead, practiceMints } from './market.js';

const freshness = 90_000;
const unsigned = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const accountResult = z.object({ context: z.object({ slot: unsigned }), value: z.object({
  executable: z.boolean(), owner: z.string().max(44), lamports: z.number().finite().nonnegative(),
  data: z.tuple([z.string().max(512_000), z.literal('base64')]),
}).nullable() });
export type LoanStatus = { loan: Loan | null; commitment: 'finalized'; slot: number; observedAt: string };
export type LoanProvider = (assetId: string, loanId?: string) => Promise<LoanStatus>;

export function loanReader(config: Config, fetcher: typeof fetch = fetch, clock = Date.now): LoanProvider {
  return async (assetId, loanId) => {
    if (config.cluster !== 'devnet' || config.genesisHash !== DEVNET_GENESIS)
      throw new ServiceError('CHAIN_INVALID', 'Devnet configuration required');
    practiceMints(config.mints.DEMO_SKR, config.mints.DEMO_USDC);
    const controller = new AbortController();
    const boundedFetch: typeof fetch = (input, init) => fetcher(input, { ...init,
      signal: init?.signal ? AbortSignal.any([controller.signal, init.signal]) : controller.signal });
    function read<T>(method: string, params: unknown[], schema: z.ZodType<T>) {
      if (controller.signal.aborted) throw new ServiceError('SERVICE_UNAVAILABLE', 'Chain reconciliation timed out');
      return devnetRead(method, params, schema, boundedFetch, 3000);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new ServiceError('SERVICE_UNAVAILABLE', 'Chain reconciliation timed out')); }, 8000);
      });
      return await Promise.race([deadline, (async () => {
        await confirmDevnetGenesis(boundedFetch, 3000);
        const slot = await read('getSlot', [{ commitment: 'finalized' }], unsigned);
        const seconds = await read('getBlockTime', [slot], unsigned);
        const observedAt = seconds * 1000;
        const requireFresh = () => {
          const now = clock();
          if (observedAt > now || now - observedAt > freshness) throw new ServiceError('STALE_RPC', 'Finalized chain head is stale');
        };
        requireFresh();
        const readAccount = async (address: PublicKey): Promise<AccountInfo<Buffer> | null> => {
          const data = await read('getAccountInfo', [address.toBase58(), { commitment: 'finalized', minContextSlot: slot,
            encoding: 'base64', ...(address.toBase58() === config.programId ? { dataSlice: { offset: 0, length: 0 } } : {}) }], accountResult);
          if (data.context.slot < slot) throw new ServiceError('STALE_RPC', 'Account context predates finalized head');
          if (!data.value) return null;
          const [encoded] = data.value.data;
          const bytes = Buffer.from(encoded, 'base64');
          if (bytes.toString('base64') !== encoded) throw new ServiceError('SERVICE_UNAVAILABLE', 'Invalid chain account encoding');
          return { ...data.value, data: bytes, owner: new PublicKey(data.value.owner) };
        };
        const client = new ReturnDeskClient({ getAccountInfo: readAccount,
          getGenesisHash: () => read('getGenesisHash', [], z.string()) }, { ...config, signingEnabled: false });
        const loan = loanId ? await client.getLoan(assetId, loanId) : await client.getActiveLoan(assetId);
        // Reject inconsistent lifecycle/pointer combinations across finalized reads.
        if (loan?.status === 'ACTIVE' || loan?.status === 'RETURNED') {
          const asset = await readAccount(client.assetAddress(assetId));
          if (!asset || !asset.owner.equals(client.program) || asset.data.length !== 88 || asset.executable
            || asset.data.subarray(0, 8).toString() !== 'RDASST01') throw new ServiceError('CHAIN_INVALID', 'Invalid chain asset');
          const current = new PublicKey(asset.data.subarray(56, 88));
          if (current.equals(client.loanAddress(assetId, loan.loanId)) !== (loan.status === 'ACTIVE'))
            throw new ServiceError('CHAIN_INVALID', 'Loan and asset state differ');
        }
        requireFresh();
        return { loan, commitment: 'finalized' as const, slot, observedAt: new Date(observedAt).toISOString() };
      })()]);
    } catch (error) {
      if (error instanceof ServiceError) throw error;
      if (error instanceof ClientError) throw new ServiceError('CHAIN_INVALID', 'Unable to verify the configured chain or loan');
      throw new ServiceError('SERVICE_UNAVAILABLE', 'Chain reconciliation unavailable');
    } finally { clearTimeout(timer); controller.abort(); }
  };
}
