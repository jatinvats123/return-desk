import { router } from 'expo-router'
import { useState } from 'react'
import { ActivityIndicator, ScrollView, View } from 'react-native'
import { TabHeader } from '@/components/desk-header'
import { Body, Button, Caption, Divider, Notice, PressableScale, Screen, Section } from '@/components/ui'
import { useTheme } from '@/constants/theme'
import { type ActivityFilter, availableFilters, useActivity } from '@/features/activity/activity'
import { ActivityRow } from '@/features/activity/activity-row'
import { formatError, sentence } from '@/utils/format-error'
import { useNow } from '@/utils/use-now'

/**
 * Activity: a ledger of real records. Filters come from the states actually present, so an empty state never shows
 * as a filter. Each row opens that loan's receipt. Pull to re-read the desk from devnet.
 */
export default function ActivityScreen() {
  const { colors, space } = useTheme()
  const now = useNow(30_000)
  const activity = useActivity(now)
  const [filter, setFilter] = useState<ActivityFilter | 'all'>('all')
  const filters = availableFilters(activity.items)
  const active = filter !== 'all' && filters.some((f) => f.filter === filter) ? filter : 'all'
  const rows = active === 'all' ? activity.items : activity.items.filter((i) => i.filter === active)

  return (
    <Screen
      inTabs
      testID="activity-screen"
      header={<TabHeader title="Activity" />}
      refreshing={activity.refreshing}
      onRefresh={() => void activity.refresh()}
    >
      {filters.length > 1 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="tablist"
          style={{ marginHorizontal: -space.xl, flexGrow: 0 }}
          contentContainerStyle={{ paddingHorizontal: space.xl, gap: space.s }}
        >
          <FilterChip
            label="All"
            count={activity.items.length}
            selected={active === 'all'}
            onPress={() => setFilter('all')}
          />
          {filters.map((f) => (
            <FilterChip
              key={f.filter}
              label={f.label}
              count={f.count}
              selected={active === f.filter}
              onPress={() => setFilter(f.filter)}
            />
          ))}
        </ScrollView>
      ) : null}

      {activity.loansError ? (
        <View testID="activity-loans-error" style={{ gap: space.s }}>
          <Notice tone="warn" title="Desk loans unavailable">
            {`${sentence(formatError(activity.loansError))} Receipts saved on this phone are still listed.`}
          </Notice>
          <Button title="Try again" variant="ghost" size="sm" fill={false} onPress={() => void activity.refresh()} />
        </View>
      ) : null}

      {activity.loading && !activity.items.length ? (
        <View testID="activity-loading" style={{ flexDirection: 'row', alignItems: 'center', gap: space.m }}>
          <ActivityIndicator color={colors.accent} />
          <Body muted>Reading the desk on Solana devnet…</Body>
        </View>
      ) : rows.length ? (
        <Section testID="activity-list">
          {rows.map((item, i) => (
            <View key={item.key}>
              {i ? <Divider inset={16} /> : null}
              <ActivityRow item={item} />
            </View>
          ))}
        </Section>
      ) : (
        <View testID="activity-empty" style={{ gap: space.s, paddingVertical: space.xxl }}>
          <Body center>No activity yet</Body>
          <Caption muted center>
            Deposits held at this desk, returns sent from this phone and receipts you save appear here.
          </Caption>
          <Button
            testID="activity-see-proof"
            title="See a published refund"
            variant="ghost"
            onPress={() => router.push('/receipt')}
          />
        </View>
      )}

      {activity.loansUnavailable ? (
        <Caption testID="activity-loans-unavailable" muted>
          Desk loans cannot be listed: the devnet program is not connected in this build. Only records on this phone are
          shown.
        </Caption>
      ) : null}
    </Screen>
  )
}

function FilterChip({
  label,
  count,
  selected,
  onPress,
}: {
  label: string
  count: number
  selected: boolean
  onPress: () => void
}) {
  const { colors, radius, space } = useTheme()
  return (
    <PressableScale
      testID={`filter-${label.toLowerCase().replace(/\s+/g, '-')}`}
      accessibilityRole="tab"
      accessibilityState={{ selected }}
      accessibilityLabel={`${label}, ${count}`}
      onPress={onPress}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s,
        minHeight: 40,
        paddingHorizontal: space.m,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: selected ? colors.accent : colors.hairline,
        backgroundColor: selected ? colors.selected : colors.surface,
      }}
      hitSlop={4}
    >
      <Caption style={{ fontFamily: 'Inter_600SemiBold', color: selected ? colors.accent : colors.text }}>
        {label}
      </Caption>
      <Caption muted tabular>
        {count}
      </Caption>
    </PressableScale>
  )
}
