// MOCKS: expo-camera (see test/camera-mock.ts) and Linking. Proves intake validation and scan handling, not real
// camera decoding.
import { act, fireEvent } from '@testing-library/react-native'
import { Linking } from 'react-native'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { camera } from '@/test/camera-mock'
import { renderWithProviders } from '@/test/test-utils'
import { ItemIntake } from './item-intake'

vi.mock('expo-camera', async () => (await import('@/test/camera-mock')).cameraModule())

const PB07 = { code: 'rd:v1:desk1:PB-07', deskId: 'desk1', assetId: 'PB-07' }

describe('ItemIntake', () => {
  const onItem = vi.fn()
  beforeEach(() => {
    camera.reset()
    onItem.mockClear()
  })
  afterEach(() => vi.restoreAllMocks())

  it('accepts a valid scanned tag', async () => {
    const screen = await renderWithProviders(<ItemIntake prompt="Scan" onItem={onItem} />)
    await act(() => camera.scan('rd:v1:desk1:PB-07'))
    expect(onItem).toHaveBeenCalledExactlyOnceWith(PB07)
    expect(screen.queryByTestId('intake-error')).toBeNull()
  })

  it('handles a tag only once while it stays in front of the camera', async () => {
    await renderWithProviders(<ItemIntake prompt="Scan" onItem={onItem} />)
    await act(() => {
      for (let i = 0; i < 20; i++) camera.scan('rd:v1:desk1:PB-07')
    })
    expect(onItem).toHaveBeenCalledOnce()
  })

  it('explains a wrong code and never opens a scanned link', async () => {
    const open = vi.spyOn(Linking, 'openURL')
    const screen = await renderWithProviders(<ItemIntake prompt="Scan" onItem={onItem} />)

    await act(() => camera.scan('https://evil.example/claim?to=me'))
    expect(screen.getByText(/Links are never opened/)).toBeTruthy()

    await act(() => camera.scan('rd:v2:desk1:PB-07'))
    expect(screen.getByText(/version is not supported/)).toBeTruthy()

    await act(() => camera.scan('rd:v1:desk1:PB-99'))
    expect(screen.getByText(/not in the desk inventory/)).toBeTruthy()

    expect(onItem).not.toHaveBeenCalled()
    expect(open).not.toHaveBeenCalled()
  })

  it('falls back to manual entry when camera permission is denied', async () => {
    camera.permission = { granted: false, canAskAgain: false, status: 'denied' }
    const openSettings = vi.spyOn(Linking, 'openSettings').mockResolvedValue(undefined)
    const screen = await renderWithProviders(<ItemIntake prompt="Scan" onItem={onItem} />)

    expect(screen.getByTestId('scanner-denied')).toBeTruthy()
    expect(screen.queryByTestId('scanner-camera')).toBeNull()
    await fireEvent.press(screen.getByTestId('scanner-settings'))
    expect(openSettings).toHaveBeenCalledOnce()

    await fireEvent.changeText(screen.getByTestId('manual-code'), 'pb-7')
    await fireEvent.press(screen.getByTestId('manual-submit'))
    expect(onItem).toHaveBeenCalledExactlyOnceWith(PB07)
  })

  it('asks for permission when it can', async () => {
    camera.permission = { granted: false, canAskAgain: true, status: 'undetermined' }
    const screen = await renderWithProviders(<ItemIntake prompt="Scan" onItem={onItem} />)
    await fireEvent.press(screen.getByTestId('scanner-allow'))
    expect(camera.request).toHaveBeenCalledOnce()
  })

  it('rejects a wrong manual code', async () => {
    const screen = await renderWithProviders(<ItemIntake prompt="Scan" onItem={onItem} />)
    await fireEvent.changeText(screen.getByTestId('manual-code'), 'PB-42')
    await fireEvent.press(screen.getByTestId('manual-submit'))
    expect(screen.getByTestId('intake-error')).toBeTruthy()
    expect(onItem).not.toHaveBeenCalled()
  })
})
