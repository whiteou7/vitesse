import { useEffect, useState } from 'react'
import { AppState } from 'react-native'

// Whether the app (or the browser tab) is in the foreground.
export function useAppActive() {
  const [active, setActive] = useState(AppState.currentState === 'active')
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'))
    return () => sub.remove()
  }, [])
  return active
}
