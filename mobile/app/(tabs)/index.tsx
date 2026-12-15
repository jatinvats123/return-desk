import { router } from 'expo-router'
import { ArrowRight, PackageCheck, ScanLine, ScanQrCode } from 'lucide-react-native'
import { useState } from 'react'
import { View } from 'react-native'
import { PracticeStatus, TabHeader } from '@/components/desk-header'
import { useSeekerWallet } from '@/components/seeker-wallet-provider'
import {
  Body,
  Button,
  Caption,
  Divider,
  ListRow,
  Notice,
  PressableScale,
  Screen,
  Section,
  Title,
} from '@/components/ui'
import { DEFAULT_DESK_ID, DESKS } from '@/constants/desk-config'
import { useTheme } from '@/constants/theme'
import { useActivity } from '@/features/activity/activity'
import { ActivityRow } from '@/features/activity/activity-row'
import { useBorrowerLoan } from '@/features/loan/use-loan'
import { useStaffState } from '@/features/return/use-return-program'
import { FLOW_ROUTES, FLOW_TITLES, useFlowSessions } from '@/features/session/flow-sessions'
import { WalletChip } from '@/features/wallet/wallet-chip'
import type { WalletOutcome } from '@/features/wallet/wallet-errors'
import { formatUnits } from '@/utils/token-units'
import { formatDuration, useNow } from '@/utils/use-now'

/**
 * Desk: the work surface at the counter. Start checkout is the one dominant action; the borrower's Scan checkout sits
 * at the bottom, under the thumb. In between, only real activity that needs someone: a flow in progress, an
 * unconfirmed return, your own loan, deposits the desk is holding. With nothing to show, the screen stays quiet.
 */
export default function DeskScreen() {
  const { space } = useTheme()
  const [outcome, setOutcome] = useState<WalletOutcome | null>(null)
  return (
    <Screen
      inTabs
      testID="home-screen"
      header={
        <TabHeader
          title="Return Desk"
          trailing={<WalletChip onOutcome={setOutcome} />}
          below={
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' }}>
              <PracticeStatus />
              <Caption muted>{DESKS[DEFAULT_DESK_ID].returnPoint}</Caption>
            </View>
          }
        />
      }
      footer={
        <Button
          testID="action-borrow"
          title="Borrowing? Scan checkout"
          variant="secondary"
          icon={ScanQrCode}
          accessibilityHint="For the borrower: scan the power bank's tag on your own phone"
          onPress={() => router.push('/borrow')}
        />
      }
    >
      {outcome ? (
        <View testID="wallet-outcome">
          <Notice tone={outcome.tone}>{outcome.message}</Notice>
        </View>
      ) : null}
      <StartCheckout />
      <Button
        testID="action-return"
        title="Return an item"
        variant="secondary"
        icon={PackageCheck}
        accessibilityHint="Desk staff only: inspect a returned unit and refund its deposit"
        onPress={() => router.push('/return')}
      />
      <DeskActivity />
    </Screen>
  )
}

/** The dominant action. Becomes "Resume checkout" while a staff checkout is in progress. */
function StartCheckout() {
  const { colors, radius, space } = useTheme()
  const session = useFlowSessions().find((s) => s.flow === 'checkout')
  const title = session ? 'Resume checkout' : 'Start checkout'
  const detail = session ? `${session.item} · ${session.stage}` : 'Scan the unit, then the borrower’s request'
  return (
    <PressableScale
      testID="action-checkout"
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityHint={detail}
      rippleColor={colors.rippleOnAccent}
      onPress={() => router.push('/checkout')}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.l,
        minHeight: 104,
        padding: space.xl,
        borderRadius: radius.xl,
        backgroundColor: colors.accent,
      }}
    >
      <View
        style={{
          width: 52,
          height: 52,
          borderRadius: radius.pill,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: 'rgba(255,255,255,0.14)',
        }}
      >
        <ScanLine size={26} color={colors.onAccent} strokeWidth={2} />
      </View>
      <View style={{ flex: 1, gap: 2 }}>
        <Title style={{ color: colors.onAccent, fontSize: 19, lineHeight: 24, fontFamily: 'Inter_700Bold' }}>
          {title}
        </Title>
        <Body style={{ color: colors.onAccent, opacity: 0.88 }} numberOfLines={2}>
          {detail}
        </Body>
      </View>
      <ArrowRight size={22} color={colors.onAccent} strokeWidth={2} />
    </PressableScale>
  )
}

/** The few rows that need someone now. Never invented: every row is a flow, a stored return or a chain record. */
function DeskActivity() {
  const { space } = useTheme()
  const now = useNow(30_000)
  const wallet = useSeekerWallet()
  const staff = useStaffState(DEFAULT_DESK_ID)
  const sessions = useFlowSessions().filter((s) => s.flow !== 'checkout')
  const own = useBorrowerLoan(wallet.account?.address)
  const activity = useActivity(now)
  const ownLoan = own.data && own.data.source === 'chain' ? own.data : null
  // Staff see what the desk holds; everyone sees what this phone sent or saved, and their own loan.
  const rows = activity.items
    .filter((i) => staff.kind === 'verified' || i.filter === 'unconfirmed' || i.filter === 'saved')
    .filter((i) => !ownLoan || i.loanId !== ownLoan.loan.loanId)
    .slice(0, 3)
  const more = activity.items.length > rows.length + (ownLoan ? 1 : 0)

  if (!sessions.length && !rows.length && !ownLoan) {
    return (
      <View testID="desk-empty" style={{ flex: 1, justifyContent: 'center', paddingVertical: space.xxxl }}>
        <Caption muted center>
          Nothing waiting. Checkouts in progress and receipts appear here.
        </Caption>
      </View>
    )
  }

  return (
    <View testID="desk-activity" style={{ gap: space.xl }}>
      {sessions.length ? (
        <Section title="In progress" testID="desk-in-progress">
          {sessions.map((s, i) => (
            <View key={s.flow}>
              {i ? <Divider inset={16} /> : null}
              <ListRow
                testID={`resume-${s.flow}`}
                title={`${FLOW_TITLES[s.flow]} · ${s.item}`}
                subtitle={s.stage}
                trailing={<Caption tone="accent">Resume</Caption>}
                onPress={() => router.push(FLOW_ROUTES[s.flow])}
              />
            </View>
          ))}
        </Section>
      ) : null}

      {ownLoan ? (
        <Section title="Your loan">
          <ListRow
            testID="desk-own-loan"
            title={`${ownLoan.loan.assetId} · ${formatUnits(ownLoan.loan.principalRaw, ownLoan.loan.decimals)} ${ownLoan.testAsset}`}
            subtitle={
              ownLoan.loan.dueAt
                ? Date.parse(ownLoan.loan.dueAt) > now
                  ? `Due back in ${formatDuration(Date.parse(ownLoan.loan.dueAt) - now)}`
                  : 'Overdue · bring it to the desk'
                : 'Waiting for you to lock the deposit'
            }
            onPress={() => router.push('/loan')}
          />
        </Section>
      ) : null}

      {rows.length ? (
        <Section
          title={staff.kind === 'verified' ? 'At the desk' : 'On this phone'}
          trailing={
            more ? (
              <Button
                testID="desk-see-all"
                title="See all"
                variant="ghost"
                size="sm"
                fill={false}
                onPress={() => router.navigate('/activity')}
              />
            ) : undefined
          }
        >
          {rows.map((item, i) => (
            <View key={item.key}>
              {i ? <Divider inset={16} /> : null}
              <ActivityRow item={item} />
            </View>
          ))}
        </Section>
      ) : null}
    </View>
  )
}
