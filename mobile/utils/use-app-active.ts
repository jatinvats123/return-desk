import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

/** True while the app is in the foreground. Used to keep polling strictly foreground-only. */
export function useAppActive() {
  const [active, setActive] = useState(
    () => AppState.currentState !== 'background' && AppState.currentState !== 'inactive',
  )
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => setActive(state === 'active'))
    return () => sub.remove()
  }, [])
  return active
}
