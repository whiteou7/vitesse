import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Vibration } from 'react-native'
import { useAppActive } from '../hooks/useAppActive'
import { useKeepAwakeWhile } from '../hooks/useKeepAwakeWhile'
import { BUZZ, cancelRestAlert, scheduleRestAlert } from '../services/restAlert'
import { useSettings } from './settings'

// The rest timer between sets. It lives above the tabs, so it keeps counting on every screen and the Record
// screen can start it when a set stops.
// idle: not started, `left` s on the clock. running: ends at `endAt` (ms). paused: `left` s to go. done: ran out.
export type TimerKind = 'idle' | 'running' | 'paused' | 'done'
type State = { kind: TimerKind; endAt: number; left: number }

type Ctx = State & {
  start: (seconds?: number) => void // from the full length unless given
  toggle: () => void // start, pause or resume
  reset: () => void
  adjust: (seconds: number) => void // negative takes time off
}
const TimerContext = createContext<Ctx | null>(null)
export const useTimer = () => useContext(TimerContext)!


export function TimerProvider({ children }: { children: ReactNode }) {
  const settings = useSettings()
  const length = Math.round(settings.restMinutes * 60)
  const [st, setSt] = useState<State>({ kind: 'idle', endAt: 0, left: length })
  const ref = useRef(st)
  ref.current = st
  const fg = useAppActive()
  // The phone stays awake while the timer runs and the app is open, so the buzz isn't held up by a sleeping app.
  useKeepAwakeWhile(st.kind === 'running' && fg, 'rest')

  // A new default length shows straight away on a timer that hasn't started.
  useEffect(() => setSt((cur) => (cur.kind === 'idle' ? { ...cur, left: length } : cur)), [length])

  // A notification is scheduled for the end while the timer runs, and buzzes when the app is in the background.
  useEffect(() => {
    if (st.kind === 'running') scheduleRestAlert(st.endAt)
    else if (st.kind !== 'done') cancelRestAlert() // done: the notification may be showing, leave it
  }, [st.kind, st.endAt])

  // late: the app was away when the time ran out, so the notification has already buzzed. Otherwise the buzz is
  // here, and the notification (perhaps still set for a later end, before time was taken off) is dropped.
  const finish = (late = false) => {
    setSt({ kind: 'done', endAt: 0, left: 0 })
    if (late) return
    cancelRestAlert()
    Vibration.vibrate(BUZZ) // iOS buzzes once whatever the pattern
  }
  // Ends on time, or as soon as the app is back if it was in the background when the time ran out.
  useEffect(() => {
    if (st.kind !== 'running') return
    const id = setTimeout(() => finish(Date.now() - st.endAt > 2000), Math.max(st.endAt - Date.now(), 0))
    return () => clearTimeout(id)
  }, [st.kind, st.endAt]) // eslint-disable-line react-hooks/exhaustive-deps

  const start = (seconds = length) => {
    Vibration.cancel()
    setSt({ kind: 'running', endAt: Date.now() + seconds * 1000, left: seconds })
  }
  const toggle = () => {
    const cur = ref.current
    if (cur.kind === 'running') setSt({ kind: 'paused', endAt: 0, left: Math.max((cur.endAt - Date.now()) / 1000, 0) })
    else start(cur.kind === 'done' || cur.left <= 0 ? length : cur.left)
  }
  const reset = () => {
    Vibration.cancel()
    setSt({ kind: 'idle', endAt: 0, left: length })
  }
  const adjust = (seconds: number) => {
    const cur = ref.current
    if (cur.kind === 'running') {
      const endAt = cur.endAt + seconds * 1000
      if (endAt <= Date.now()) finish()
      else setSt({ ...cur, endAt })
    } else if (cur.kind !== 'done') setSt({ ...cur, left: Math.max(cur.left + seconds, 0) })
  }

  return <TimerContext.Provider value={{ ...st, start, toggle, reset, adjust }}>{children}</TimerContext.Provider>
}

// Whole seconds left, ticking while the timer runs.
export function useTimeLeft() {
  const tm = useTimer()
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (tm.kind !== 'running') return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [tm.kind, tm.endAt])
  return Math.ceil(tm.kind === 'running' ? Math.max((tm.endAt - now) / 1000, 0) : tm.left)
}

// 90 -> "1:30"
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`
