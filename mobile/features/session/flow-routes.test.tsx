// MOCKS: expo-router/js-tabs, to capture the screens the tabs layout declares. The real router cannot load under
// vitest (native Expo modules), so this guards the configuration that broke on the phone rather than navigating.
import { render } from '@testing-library/react-native'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import TabsLayout from '@/app/(tabs)/_layout'

type ScreenProps = { name: string; options?: Record<string, unknown> }
const screens = vi.hoisted(() => [] as ScreenProps[])

vi.mock('expo-router/js-tabs', () => {
  const Screen = (props: ScreenProps) => {
    screens.push(props)
    return null
  }
  const Tabs = Object.assign(({ children }: { children: ReactNode }) => <>{children}</>, { Screen })
  return { Tabs }
})

describe('tabs layout', () => {
  it('declares the four destinations and the four focused flows', async () => {
    screens.length = 0
    await render(<TabsLayout />)
    expect(screens.map((s) => s.name)).toEqual([
      'index',
      'activity',
      'practice',
      'settings',
      'checkout',
      'borrow',
      'return',
      'round',
    ])
  })

  it('never hides a flow with href, which this expo-router turns into a redirect away from it', async () => {
    // With `href: null`, router.push('/checkout') bounced straight back to Desk on the phone: Start checkout, Return an
    // item and Scan checkout did nothing. The custom TabBar alone keeps the flows out of the bar.
    screens.length = 0
    await render(<TabsLayout />)
    for (const screen of screens) {
      expect(screen.options ?? {}, screen.name).not.toHaveProperty('href')
      expect(screen.options ?? {}, screen.name).not.toHaveProperty('hidden')
    }
  })
})
