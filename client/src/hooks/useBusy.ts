import { useState } from 'react'

// Which named action is running ('' when none). run(name, fn) makes a handler that marks it busy while fn runs
// and hands any error to onError.
export function useBusy(onError: (e: unknown) => void) {
  const [busy, setBusy] = useState('')
  const run = (name: string, fn: () => Promise<void>) => async () => {
    setBusy(name)
    try {
      await fn()
    } catch (e) {
      onError(e)
    }
    setBusy('')
  }
  return { busy, setBusy, run }
}
