import { useEffect, useRef, useState } from 'react'
import { getStatus, type Status } from '../services/api'

// Polls the server's status: one request at a time, 300 ms apart, only while `active` (screen focused and app
// in the foreground). The loop starts over when `restart` changes. onStatus sees each status as it arrives.
export function useServerStatus(active: boolean, restart: unknown[], onStatus?: (st: Status) => void) {
  const [status, setStatus] = useState<Status | null>(null)
  const listener = useRef(onStatus)
  listener.current = onStatus

  useEffect(() => {
    if (!active) return
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const st = await getStatus()
        if (stop) return
        setStatus(st)
        listener.current?.(st)
      } catch {
        if (!stop) setStatus(null)
      }
      if (!stop) timer = setTimeout(tick, 300)
    }
    tick()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [active, ...restart]) // eslint-disable-line react-hooks/exhaustive-deps

  return [status, setStatus] as const
}
