import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { useEffect } from 'react'

// Keeps the screen on while `on`. A browser drops the wake lock whenever the page is hidden, so pass the
// foreground state in `on` too and the lock is taken again on return.
export function useKeepAwakeWhile(on: boolean, tag: string) {
  useEffect(() => {
    if (!on) return
    activateKeepAwakeAsync(tag).catch(() => {})
    return () => void deactivateKeepAwake(tag).catch(() => {})
  }, [on, tag])
}
