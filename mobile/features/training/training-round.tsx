import { useRef, useState } from 'react'
import { Linking, TextInput, View } from 'react-native'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import { Reveal } from '@/components/reveal'
import { SignSummary } from '@/components/sign-summary'
import { Amount, Body, Button, Caption, Card, H2, Label, Notice } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { useChainSender } from '@/features/chain/use-chain'
import { explorerTx } from '@/features/receipt/receipt'
import { returnErrorCode } from '@/features/return/return-program'
import type { Loan } from '@/generated/chain-client'
import { formatError } from '@/utils/format-error'
import { shortAddress } from '@/utils/short-address'
import { formatUnits } from '@/utils/token-units'
import { formatUtc, useNow } from '@/utils/use-now'
import { useFlowReport } from '@/features/session/flow-sessions'
import { trainingDesk, TRAINING_INVITE, type TrainingDesk, type TrainingSession } from './training-desk'

export function TrainingRound({ desk = trainingDesk }: { desk?: TrainingDesk | null }) {
  const wallet = useSeekerWallet()
  const { space } = useTheme()
  const address = wallet.account?.address
  const [connectionError, setConnectionError] = useState('')
  return (
    <View style={{ gap: space.l }} testID="training-round">
      <View style={{ gap: space.s }}>
        <H2>Try your own refund</H2>
        <Body muted>
          Use a training invitation and your wallet to lock a deposit, simulate handing the power bank back, and see the
          refund arrive.
        </Body>
        <Caption muted>
          The training desk provides practice tokens and test SOL for network costs. Both have no cash value.
        </Caption>
      </View>
      {!desk ? (
        <Notice tone="info" title="Training desk setup needed">
          This build has no personal training desk configured. The PB-07 return challenge is still available.
        </Notice>
      ) : address ? (
        <BorrowerRound key={address} desk={desk} borrower={address} />
      ) : (
        <Card>
          <Button
            title="Connect devnet wallet"
            loading={wallet.busy}
            onPress={() => {
              setConnectionError('')
              void wallet.connect().catch((error) => setConnectionError(formatError(error)))
            }}
          />
          {connectionError ? <Notice tone="warn">{connectionError}</Notice> : null}
        </Card>
      )}
    </View>
  )
}

function BorrowerRound({ desk, borrower }: { desk: TrainingDesk; borrower: string }) {
  const sender = useChainSender()
  const now = useNow()
  const { colors, space, radius, type } = useTheme()
  const running = useRef(false)
  const lastAttemptHeight = useRef<bigint | null>(null)
  const [action, setAction] = useState<'prepare' | 'fund' | 'check' | 'return' | null>(null)
  const [code, setCode] = useState('')
  const [session, setSession] = useState<TrainingSession | null>(null)
  const [loan, setLoan] = useState<Loan | null>(null)
  const [signature, setSignature] = useState<string | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const invite = code.trim().toLowerCase()
  const expired = loan?.status === 'OFFERED' && Date.parse(loan.quoteExpiresAt) <= now
  useFlowReport(
    'round',
    session
      ? {
          item: session.assetId,
          stage:
            loan?.status === 'RETURNED'
              ? signature
                ? 'Refund verified'
                : 'Returned · refund proof pending'
              : loan?.status === 'ACTIVE'
                ? 'Deposit locked · simulate the return'
                : pending
                  ? 'Funding unconfirmed · check Solana'
                  : 'Lock your practice deposit',
        }
      : null,
  )

  async function perform(next: NonNullable<typeof action>, run: () => Promise<void>) {
    if (running.current) return
    running.current = true
    setAction(next)
    setError('')
    setMessage('')
    try {
      await run()
    } catch (cause) {
      setError(returnErrorCode(cause) === 'declined' ? 'Wallet request cancelled.' : formatError(cause))
    } finally {
      running.current = false
      setAction(null)
    }
  }

  async function read(current: TrainingSession) {
    const verified = await desk.read(current, borrower)
    setLoan(verified)
    if (verified.status === 'RETURNED') {
      setPending(false)
      setSignature(await desk.verifyRefund(verified))
    } else if (verified.status === 'ACTIVE') {
      setPending(false)
    } else if (lastAttemptHeight.current !== null) {
      const height = BigInt(await desk.blockHeight())
      if (height > lastAttemptHeight.current) {
        lastAttemptHeight.current = null
        setPending(false)
      }
    }
  }

  function prepare() {
    if (!TRAINING_INVITE.test(invite) || pending) return
    void perform('prepare', async () => {
      const selected = await desk.prepare(invite, borrower)
      setSession(selected)
      await read(selected)
    })
  }

  function fund() {
    if (!loan || !session || loan.status !== 'OFFERED' || Date.parse(loan.quoteExpiresAt) <= Date.now() || pending)
      return
    void perform('fund', async () => {
      const reviewed = loan
      const outcome = await desk.fund(reviewed, {
        address: sender.address,
        send: (instructions) =>
          sender.send(instructions, async (height) => {
            lastAttemptHeight.current = BigInt(height)
          }),
      })
      if (outcome.kind === 'pending') {
        setPending(lastAttemptHeight.current !== null)
        setMessage('Funding is still unconfirmed. Check Solana before trying again.')
        await read(session)
      } else {
        await read(session)
        setMessage(outcome.verified ? 'The wallet debit and vault credit matched.' : 'The deposit is active on Solana.')
      }
    })
  }

  function settle() {
    if (!session || loan?.status !== 'ACTIVE') return
    void perform('return', async () => {
      try {
        await desk.refund(invite, borrower, session)
      } catch (error) {
        // A timeout may occur after the worker sent the refund. Read the same loan before presenting the error.
        const current = await desk.read(session, borrower)
        if (current.status !== 'RETURNED') throw error
      }
      await read(session)
    })
  }

  return (
    <View style={{ gap: space.l }}>
      {!session ? (
        <Card>
          <Label muted>Training invitation</Label>
          <TextInput
            testID="training-invitation"
            accessibilityLabel="Training invitation"
            value={code}
            onChangeText={setCode}
            editable={!action}
            autoCorrect={false}
            autoCapitalize="none"
            secureTextEntry
            maxLength={36}
            style={{
              color: colors.text,
              ...type.body,
              borderColor: colors.control,
              borderWidth: 1,
              borderRadius: radius.m,
              minHeight: 48,
              paddingHorizontal: space.m,
              backgroundColor: colors.surface,
            }}
          />
          <Button
            testID="training-prepare"
            title="Prepare my deposit"
            disabled={!TRAINING_INVITE.test(invite)}
            loading={action === 'prepare'}
            onPress={prepare}
          />
          <Caption muted>
            Use the invitation from the training desk. Enter it again with the same wallet to resume.
          </Caption>
        </Card>
      ) : null}
      {loan ? (
        <Card>
          <Label muted>
            {loan.assetId} · {loan.status === 'OFFERED' ? 'Training offer' : 'Your training loan'}
          </Label>
          <Amount>{formatUnits(loan.principalRaw, loan.decimals)} DEMO_SKR</Amount>
          <Caption muted>Original wallet {shortAddress(borrower, 6)} · Fixed practice deposit</Caption>
          {loan.status === 'OFFERED' ? <Caption muted>Offer expires {formatUtc(loan.quoteExpiresAt)}</Caption> : null}
          {loan.status === 'OFFERED' && !expired ? (
            <SignSummary
              action="Lock practice deposit"
              amount={formatUnits(loan.principalRaw, loan.decimals)}
              token="DEMO_SKR · valueless test token"
              detail={`Comes back to ${shortAddress(borrower, 6)} when the training worker confirms the return.`}
            />
          ) : null}
          {loan.status === 'OFFERED' && !expired ? (
            <Button
              testID="training-fund"
              title="Lock deposit in wallet"
              loading={action === 'fund'}
              disabled={pending || !!action}
              onPress={fund}
            />
          ) : null}
          {expired && !pending ? (
            <Button
              title="Refresh expired offer"
              loading={action === 'prepare'}
              disabled={!!action}
              onPress={prepare}
            />
          ) : null}
          {loan.status === 'ACTIVE' ? (
            <>
              <Notice tone="info" title="Deposit locked on Solana">
                The training worker handles the simulated handoff. Your wallet does not need to sign the refund.
              </Notice>
              <Button
                testID="training-return"
                title="Simulate return and refund"
                loading={action === 'return'}
                disabled={!!action}
                onPress={settle}
              />
            </>
          ) : null}
          {loan.status === 'RETURNED' ? (
            signature ? (
              <Reveal style={{ gap: space.m }}>
                <Notice tone="success" title="Exact refund verified">
                  {`${formatUnits(loan.principalRaw, loan.decimals)} DEMO_SKR went back to the wallet that funded this loan. The vault paid the same amount once.`}
                </Notice>
                <Button
                  title="View finalized refund transaction"
                  variant="secondary"
                  onPress={() => void Linking.openURL(explorerTx(signature)).catch(() => undefined)}
                />
              </Reveal>
            ) : (
              <Notice tone="warn" title="Return recorded · refund proof pending">
                Check Solana again for the finalized transaction and its exact token movements.
              </Notice>
            )
          ) : null}
        </Card>
      ) : null}
      {session ? (
        <Button
          testID="training-check"
          title={signature ? 'Check refund again' : 'Check on Solana'}
          variant="ghost"
          loading={action === 'check'}
          disabled={!!action}
          onPress={() => void perform('check', () => read(session))}
        />
      ) : null}
      {message ? <Caption>{message}</Caption> : null}
      {error ? <Notice tone="warn">{error}</Notice> : null}
    </View>
  )
}
