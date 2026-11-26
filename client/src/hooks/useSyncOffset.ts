import { useEffect, useRef, useState } from 'react'

// The video's sync offset (s). nudge() moves it at once and saves it 600 ms after the last tap.
export function useSyncOffset(save: (offset: number) => void) {
  const [offset, setOffset] = useState(0)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])
  const nudge = (d: number) => {
    const next = Math.round((offset + d) * 10) / 10
    if (Math.abs(next) > 600) return
    setOffset(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => save(next), 600)
  }
  return { offset, setOffset, nudge }
}
