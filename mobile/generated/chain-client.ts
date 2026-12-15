// Generated from chain/exports/client.ts (SHA256 502f6d5cfd835a88c52e0557e7e93a9821134ca9bcdf9292928115a46deb05e2). Do not edit: run npm run sync:chain.
import { Buffer } from "buffer";
import { sha256 } from "@noble/hashes/sha256";
import { AccountInfo, Connection, PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js";

export const TOKEN_PROGRAM = new PublicKey("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
export const ASSOCIATED_TOKEN_PROGRAM = new PublicKey("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
export const DEVNET_GENESIS = "EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG";
export const PUBLIC_GENESIS = Object.freeze([DEVNET_GENESIS, "5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d", "4uhcVJyU9pJkvQyS88uRDiswHXSCkY3zQawwpjk2NsNY"]);
export const PROGRAM_ERRORS = Object.freeze({
  6000: "Unauthorized", 6001: "InvalidConfig", 6002: "InvalidAccount", 6003: "InvalidState",
  6004: "OfferExpired", 6005: "InvalidTerms", 6006: "AssetBusy", 6007: "WrongMint",
  6008: "WrongBorrower", 6009: "InvalidToken",
});
export class ClientError extends Error {
  constructor(public readonly code: string, message: string) { super(message); this.name = "ReturnDeskClientError"; }
}
function check(value: unknown, code: string, message: string): asserts value {
  if (!value) throw new ClientError(code, message);
}
export interface Config {
  cluster: "localnet" | "devnet";
  programId: string; deskAuthority: string; deskAddress: string; deskId: string; worker: string;
  mints: { DEMO_SKR: string; DEMO_USDC: string };
  genesisHash: string; practice: true; signingEnabled: boolean;
}
export interface Loan {
  cluster: "localnet" | "devnet"; programId: string; deskId: string; assetId: string; loanId: string;
  status: "OFFERED" | "ACTIVE" | "RETURNED"; worker: string; borrower: string; mint: string;
  decimals: 6; principalRaw: string; termHours: 4 | 24; quoteExpiresAt: string;
  fundedAt: string | null; dueAt: string | null; returnedAt: string | null;
  policyVersion: string; termsDigest: string;
}
export interface Offer {
  assetId: string; loanId: string; borrower: string; mint: string; principalRaw: string;
  termHours: 4 | 24; quoteExpiresAt: string; policyVersion: string;
}
export type AccountReader = Pick<Connection, "getAccountInfo" | "getGenesisHash">;
const ZERO = SystemProgram.programId;
function key(value: string): PublicKey {
  check(typeof value === "string", "CONFIG_INVALID", "Public key must be a base58 string");
  try { return new PublicKey(value); } catch { throw new ClientError("CONFIG_INVALID", "Invalid public key"); }
}
const hex = (value: Uint8Array) => Buffer.from(value).toString("hex");
export function fixedText(value: string, size: number): Buffer {
  check(typeof value === "string" && /^[A-Za-z0-9_.-]+$/.test(value) && value.length <= size,
    "TERMS_INVALID", `Expected 1..${size} ASCII identifier characters`);
  const out = Buffer.alloc(size); out.write(value, "ascii"); return out;
}
function readText(bytes: Buffer): string {
  const end = bytes.indexOf(0); const len = end < 0 ? bytes.length : end;
  const text = bytes.subarray(0, len).toString("ascii");
  check(bytes.subarray(len).every(v => v === 0) && fixedText(text, bytes.length).equals(bytes),
    "ACCOUNT_INVALID", "Invalid padded identifier"); return text;
}
export function loanIdBytes(id: string): Buffer {
  check(typeof id === "string" && /^[0-9a-f]{64}$/.test(id) && !/^0+$/.test(id),
    "TERMS_INVALID", "loanId must be nonzero 32-byte lowercase hex"); return Buffer.from(id, "hex");
}
export function principalBytes(raw: string): Buffer {
  check(typeof raw === "string" && /^[1-9][0-9]*$/.test(raw), "TERMS_INVALID", "Use a positive decimal integer string");
  const value = BigInt(raw); check(value <= 0xffffffffffffffffn, "TERMS_INVALID", "Principal exceeds u64");
  const out = Buffer.alloc(8); out.writeBigUInt64LE(value); return out;
}
function expiryBytes(iso: string): Buffer {
  check(typeof iso === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.000)?Z$/.test(iso),
    "TERMS_INVALID", "Expiry must be UTC ISO seconds");
  const ms = Date.parse(iso); check(Number.isFinite(ms), "TERMS_INVALID", "Invalid expiry");
  check(new Date(ms).toISOString().replace(".000Z", "Z") === iso.replace(".000Z", "Z"),
    "TERMS_INVALID", "Invalid calendar date");
  const out = Buffer.alloc(8); out.writeBigInt64LE(BigInt(ms / 1000)); return out;
}
function isoSeconds(value: bigint): string {
  check(value >= -8640000000000n && value <= 8640000000000n, "ACCOUNT_INVALID", "Timestamp out of range");
  return new Date(Number(value) * 1000).toISOString();
}
function termBytes(hours: number): Buffer {
  check(hours === 4 || hours === 24, "TERMS_INVALID", "Term must be 4h or 24h");
  const out = Buffer.alloc(2); out.writeUInt16LE(hours); return out;
}
const meta = (pubkey: PublicKey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });
export function canonicalAta(owner: PublicKey, mint: PublicKey): PublicKey {
  return PublicKey.findProgramAddressSync([owner.toBuffer(), TOKEN_PROGRAM.toBuffer(), mint.toBuffer()], ASSOCIATED_TOKEN_PROGRAM)[0];
}
export function deriveDesk(program: PublicKey, admin: PublicKey, id: string): PublicKey {
  return PublicKey.findProgramAddressSync([Buffer.from("desk"), admin.toBuffer(), fixedText(id, 16)], program)[0];
}
export function termsDigest(config: Config, asset: PublicKey, offer: Offer): string {
  return hex(sha256(Buffer.concat([Buffer.from("rd:terms:v1"), key(config.deskAddress).toBuffer(), asset.toBuffer(),
    loanIdBytes(offer.loanId), key(config.worker).toBuffer(), key(offer.borrower).toBuffer(), key(offer.mint).toBuffer(),
    principalBytes(offer.principalRaw), termBytes(offer.termHours), expiryBytes(offer.quoteExpiresAt), fixedText(offer.policyVersion, 32)])));
}
export function tokenAmount(account: AccountInfo<Buffer>, mint: PublicKey, owner: PublicKey): bigint {
  check(account.owner.equals(TOKEN_PROGRAM) && !account.executable && account.data.length === 165 && account.data[108] === 1
    && new PublicKey(account.data.subarray(0, 32)).equals(mint) && new PublicKey(account.data.subarray(32, 64)).equals(owner),
    "ACCOUNT_INVALID", "Unexpected token account"); return account.data.readBigUInt64LE(64);
}
export class ReturnDeskClient {
  readonly config: Readonly<Config>;
  readonly program: PublicKey;
  readonly desk: PublicKey;
  constructor(private readonly rpc: AccountReader, config: Config) {
    check(config?.practice === true && ["devnet", "localnet"].includes(config.cluster), "CONFIG_INVALID", "Practice cluster required");
    this.program = key(config.programId); this.desk = key(config.deskAddress);
    const admin = key(config.deskAuthority); const worker = key(config.worker);
    const a = key(config.mints?.DEMO_SKR); const b = key(config.mints?.DEMO_USDC);
    check(!worker.equals(ZERO) && !admin.equals(ZERO) && !this.program.equals(ZERO) && !a.equals(b)
      && !a.equals(ZERO) && !b.equals(ZERO), "CONFIG_INVALID", "Distinct mints and valid roles required");
    check(deriveDesk(this.program, admin, config.deskId).equals(this.desk), "CONFIG_INVALID", "Desk differs from pinned administrator");
    key(config.genesisHash);
    check(config.cluster === "devnet" ? config.genesisHash === DEVNET_GENESIS : !PUBLIC_GENESIS.includes(config.genesisHash),
      "CONFIG_INVALID", "Cluster/genesis mismatch; mainnet and testnet are disabled");
    check(typeof config.signingEnabled === "boolean", "CONFIG_INVALID", "Explicit signingEnabled required");
    this.config = Object.freeze({ ...config, mints: Object.freeze({ ...config.mints }) });
  }
  assetAddress(id: string): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from("asset"), this.desk.toBuffer(), fixedText(id, 16)], this.program)[0];
  }
  loanAddress(assetId: string, id: string): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from("loan"), this.assetAddress(assetId).toBuffer(), loanIdBytes(id)], this.program)[0];
  }
  vaultAddress(loan: PublicKey): PublicKey {
    return PublicKey.findProgramAddressSync([Buffer.from("vault"), loan.toBuffer()], this.program)[0];
  }
  private action(): void { check(this.config.signingEnabled, "READ_ONLY_CONFIG", "Signing is disabled"); }
  async verifyNetwork(): Promise<void> {
    check(await this.rpc.getGenesisHash() === this.config.genesisHash, "CLUSTER_MISMATCH", "RPC genesis differs from configuration");
    const program = await this.rpc.getAccountInfo(this.program, "finalized");
    check(program?.executable, "ACCOUNT_INVALID", "Configured program is not executable");
  }
  private async account(address: PublicKey, magic: string, size: number): Promise<Buffer | null> {
    const value = await this.rpc.getAccountInfo(address, "finalized"); if (!value) return null;
    check(value.owner.equals(this.program) && !value.executable && value.data.length === size
      && value.data.subarray(0, 8).toString("ascii") === magic, "ACCOUNT_INVALID", "Unexpected program account");
    return Buffer.from(value.data);
  }
  private async verifiedDesk(): Promise<void> {
    await this.verifyNetwork(); const d = await this.account(this.desk, "RDDESK01", 152);
    check(d, "NOT_FOUND", "Desk configuration missing");
    check(new PublicKey(d.subarray(8, 40)).equals(key(this.config.deskAuthority))
      && new PublicKey(d.subarray(40, 72)).equals(key(this.config.worker)) && readText(d.subarray(72, 88)) === this.config.deskId
      && new PublicKey(d.subarray(88, 120)).equals(key(this.config.mints.DEMO_SKR))
      && new PublicKey(d.subarray(120, 152)).equals(key(this.config.mints.DEMO_USDC)), "CONFIG_INVALID", "Chain desk differs from configuration");
  }
  private async asset(id: string): Promise<Buffer> {
    const d = await this.account(this.assetAddress(id), "RDASST01", 88);
    check(d && new PublicKey(d.subarray(8, 40)).equals(this.desk) && readText(d.subarray(40, 56)) === id,
      "ACCOUNT_INVALID", "Asset is not registered to pinned desk"); return d;
  }
  private async mint(address: PublicKey): Promise<void> {
    const a = await this.rpc.getAccountInfo(address, "finalized");
    check(a && a.owner.equals(TOKEN_PROGRAM) && !a.executable && a.data.length === 82 && a.data[44] === 6 && a.data[45] === 1,
      "ACCOUNT_INVALID", "Expected initialized six-decimal classic SPL mint");
  }
  private async destination(owner: PublicKey, mint: PublicKey): Promise<PublicKey> {
    const address = canonicalAta(owner, mint); const a = await this.rpc.getAccountInfo(address, "finalized");
    check(a && a.owner.equals(TOKEN_PROGRAM), "PENDING_REVIEW", "Original canonical token account is missing; recreate it for the bound borrower");
    tokenAmount(a, mint, owner); return address;
  }
  async getLoan(assetId: string, id: string): Promise<Loan | null> {
    await this.verifiedDesk(); await this.asset(assetId);
    const d = await this.account(this.loanAddress(assetId, id), "RDLOAN01", 308); if (!d) return null;
    const status = ([null, "OFFERED", "ACTIVE", "RETURNED"] as const)[d[8]];
    check(status, "ACCOUNT_INVALID", "Unknown loan status");
    const expected = PublicKey.findProgramAddressSync([Buffer.from("loan"), this.assetAddress(assetId).toBuffer(), loanIdBytes(id)], this.program);
    check(d[9] === expected[1] && new PublicKey(d.subarray(10, 42)).equals(this.desk)
      && new PublicKey(d.subarray(42, 74)).equals(this.assetAddress(assetId)) && hex(d.subarray(74, 106)) === id,
      "ACCOUNT_INVALID", "Loan binding differs");
    const loan: Loan = { cluster: this.config.cluster, programId: this.program.toBase58(), deskId: this.config.deskId,
      assetId, loanId: id, status, worker: new PublicKey(d.subarray(106, 138)).toBase58(), borrower: new PublicKey(d.subarray(138, 170)).toBase58(),
      mint: new PublicKey(d.subarray(170, 202)).toBase58(), decimals: 6, principalRaw: d.readBigUInt64LE(202).toString(),
      termHours: d.readUInt16LE(210) as 4 | 24, quoteExpiresAt: isoSeconds(d.readBigInt64LE(212)),
      fundedAt: status === "OFFERED" ? null : isoSeconds(d.readBigInt64LE(220)), dueAt: status === "OFFERED" ? null : isoSeconds(d.readBigInt64LE(228)),
      returnedAt: status === "RETURNED" ? isoSeconds(d.readBigInt64LE(236)) : null,
      policyVersion: readText(d.subarray(244, 276)), termsDigest: hex(d.subarray(276, 308)) };
    check(loan.worker === this.config.worker && Object.values(this.config.mints).includes(loan.mint) && loan.borrower !== ZERO.toBase58(),
      "ACCOUNT_INVALID", "Loan roles or mint differ");
    check(termsDigest(this.config, this.assetAddress(assetId), loan) === loan.termsDigest, "ACCOUNT_INVALID", "Bound terms digest differs");
    if (status === "OFFERED") check(d.subarray(220, 244).every(v => v === 0), "ACCOUNT_INVALID", "Unfunded timestamps differ");
    else check(d.readBigInt64LE(228) === d.readBigInt64LE(220) + BigInt(loan.termHours * 3600), "ACCOUNT_INVALID", "Due time differs");
    if (status !== "RETURNED") check(d.readBigInt64LE(236) === 0n, "ACCOUNT_INVALID", "Unsettled return timestamp differs");
    return loan;
  }
  async getActiveLoan(assetId: string): Promise<Loan | null> {
    await this.verifiedDesk(); const d = await this.asset(assetId); const current = new PublicKey(d.subarray(56, 88));
    if (current.equals(ZERO)) return null;
    const receipt = await this.account(current, "RDLOAN01", 308);
    check(receipt, "ACCOUNT_INVALID", "Asset points to missing loan"); const id = hex(receipt.subarray(74, 106));
    check(current.equals(this.loanAddress(assetId, id)), "ACCOUNT_INVALID", "Asset loan PDA differs");
    const result = await this.getLoan(assetId, id);
    check(result && result.status !== "RETURNED", "ACCOUNT_INVALID", "Asset points to closed loan"); return result;
  }
  initializeDesk(): TransactionInstruction {
    this.action();
    return new TransactionInstruction({ programId: this.program, data: Buffer.concat([Buffer.from([1]), key(this.config.worker).toBuffer(),
      fixedText(this.config.deskId, 16), key(this.config.mints.DEMO_SKR).toBuffer(), key(this.config.mints.DEMO_USDC).toBuffer()]),
      keys: [meta(key(this.config.deskAuthority), true, true), meta(this.desk, true), meta(key(this.config.mints.DEMO_SKR)), meta(key(this.config.mints.DEMO_USDC)), meta(ZERO)] });
  }
  async registerAsset(assetId: string): Promise<TransactionInstruction> {
    this.action(); await this.verifiedDesk();
    return new TransactionInstruction({ programId: this.program, data: Buffer.concat([Buffer.from([2]), fixedText(assetId, 16)]),
      keys: [meta(key(this.config.deskAuthority), true, true), meta(this.desk), meta(this.assetAddress(assetId), true), meta(ZERO)] });
  }
  async createOffer(offer: Offer): Promise<TransactionInstruction> {
    this.action(); await this.verifiedDesk(); const unit = await this.asset(offer.assetId);
    check(Object.values(this.config.mints).includes(offer.mint) && offer.borrower !== ZERO.toBase58(), "TERMS_INVALID", "Unknown practice mint or borrower");
    return new TransactionInstruction({ programId: this.program, data: Buffer.concat([Buffer.from([3]), loanIdBytes(offer.loanId), key(offer.borrower).toBuffer(),
      principalBytes(offer.principalRaw), termBytes(offer.termHours), expiryBytes(offer.quoteExpiresAt), fixedText(offer.policyVersion, 32)]),
      keys: [meta(key(this.config.worker), true, true), meta(this.desk), meta(this.assetAddress(offer.assetId), true),
        meta(this.loanAddress(offer.assetId, offer.loanId), true), meta(key(offer.mint)), meta(new PublicKey(unit.subarray(56, 88))), meta(ZERO)] });
  }
  async fundLoan(assetId: string, id: string, borrower: string, approvedDigest: string): Promise<TransactionInstruction> {
    this.action(); const loan = await this.getLoan(assetId, id);
    check(loan?.status === "OFFERED", "STATE_INVALID", "Loan is not offered");
    check(loan.borrower === borrower && loan.termsDigest === approvedDigest, "TERMS_CHANGED", "Borrower-approved terms differ");
    check((await this.getActiveLoan(assetId))?.loanId === id, "STATE_INVALID", "Offer has been replaced");
    const address = this.loanAddress(assetId, id); const mint = key(loan.mint); const owner = key(borrower);
    await this.mint(mint); const source = await this.destination(owner, mint);
    return new TransactionInstruction({ programId: this.program, data: Buffer.from([4]), keys: [meta(owner, true, true), meta(this.desk),
      meta(this.assetAddress(assetId)), meta(address, true), meta(mint), meta(source, true), meta(this.vaultAddress(address), true), meta(TOKEN_PROGRAM), meta(ZERO)] });
  }
  async returnLoan(assetId: string, id: string): Promise<TransactionInstruction> {
    this.action(); const loan = await this.getLoan(assetId, id);
    check(loan?.status === "ACTIVE", "STATE_INVALID", "Loan is not active");
    check((await this.getActiveLoan(assetId))?.loanId === id, "STATE_INVALID", "Loan is not current");
    const address = this.loanAddress(assetId, id); const mint = key(loan.mint); await this.mint(mint);
    const destination = await this.destination(key(loan.borrower), mint);
    return new TransactionInstruction({ programId: this.program, data: Buffer.from([5]), keys: [meta(key(this.config.worker), false, true), meta(this.desk),
      meta(this.assetAddress(assetId), true), meta(address, true), meta(mint), meta(destination, true), meta(this.vaultAddress(address), true), meta(TOKEN_PROGRAM)] });
  }
}
export function isOverdue(loan: Loan, now = new Date()): boolean {
  return loan.status === "ACTIVE" && loan.dueAt !== null && now.getTime() > Date.parse(loan.dueAt);
}
