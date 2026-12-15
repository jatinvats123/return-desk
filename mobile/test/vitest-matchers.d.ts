// Types only: @testing-library/react-native registers these matchers on import; this exposes them on vitest's expect.
import type { JestNativeMatchers } from '@testing-library/react-native/dist/matchers/types'
import 'vitest'

declare module 'vitest' {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface Assertion<T = any> extends JestNativeMatchers<void> {}
}
