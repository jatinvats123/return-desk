// MOCK (all tests): native-only side effects that have no JavaScript implementation under vitest-native.
// Haptic feedback is cosmetic; nothing in the app's logic depends on it.
import { vi } from 'vitest'

vi.mock('expo-haptics', () => ({
  impactAsync: async () => undefined,
  notificationAsync: async () => undefined,
  selectionAsync: async () => undefined,
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}))

