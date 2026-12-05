import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { AppState, Platform } from 'react-native'
import { getLifts, putLifts, setBaseUrl, type Lifts } from '../services/api'
import { kgToLb } from './metrics'
import type { WifiNetwork } from './wifiCreds'

export const EXERCISES = ['Squat', 'Bench', 'Deadlift']

export type Settings = {
  serverUrl: string
  units: 'kg' | 'lb'
  offset: number // default sync offset, s
  customExercises: string[]
  camera: boolean // false: the app records sensor data only, the phone's own camera films
  variations: Record<string, Variation[]> // main lift -> its variations
  videoQuality: VideoQuality // in-app recording resolution
  videoBitrate: number // in-app recording bitrate, Mbps
  saveToGallery: boolean // default for keeping the original of each in-app recording in the phone's gallery; the Record screen's file button changes it for the next set
  wifiNetworks: WifiNetwork[] // the list last sent to the tracker, so it can be edited and sent again
  hold: Hold // how the phone is held when filming in the app; the screen stays upright and the server turns the video
  restMinutes: number // the rest timer's length
  liftRest: Record<string, number> // main lift -> its rest, min, in place of restMinutes; its variations use it too
  restAutoStart: boolean // start the rest timer when a set is stopped
  videoSound: boolean // the set page's video plays with sound
}
export type Hold = 'portrait' | 'left' | 'right' // landscape: the phone's top to the left or right
export type VideoQuality = '720p' | '1080p' | '2160p'
export const VIDEO_QUALITIES: { value: VideoQuality; label: string }[] = [
  { value: '720p', label: '720p' },
  { value: '1080p', label: '1080p' },
  { value: '2160p', label: '4K' },
]
export const VIDEO_BITRATES = [4, 8, 12, 20, 40] // Mbps
// learn: whether a new set of this variation trains its main lift's constants by default.
export type Variation = { name: string; learn: boolean }
const DEFAULTS: Settings = {
  // The web app is served by the server itself, so it talks to wherever it was loaded from.
  serverUrl: Platform.OS === 'web' && typeof location !== 'undefined' ? location.origin : 'https://vbt.whiteou7.id.vn',
  units: 'kg',
  offset: 0,
  customExercises: [],
  camera: true,
  variations: {},
  videoQuality: '720p',
  videoBitrate: 4,
  saveToGallery: true,
  wifiNetworks: [],
  hold: 'portrait',
  restMinutes: 3,
  liftRest: {},
  restAutoStart: true,
  videoSound: true,
}
const KEY = 'settings'

type Ctx = Settings & { update: (patch: Partial<Settings>) => void }
export const SettingsContext = createContext<Ctx>({ ...DEFAULTS, update: () => {} })
export const useSettings = () => useContext(SettingsContext)

// Edits made through `draft` wait until save(), for the settings page's Save button.
// discard() also bumps `version`, a key that resets the page's fields.
export function useSettingsDraft() {
  const real = useSettings()
  const [patch, setPatch] = useState<Partial<Settings>>({})
  const [version, setVersion] = useState(0)
  const draft: Ctx = { ...real, ...patch, update: (p) => setPatch((cur) => ({ ...cur, ...p })) }
  const save = () => {
    real.update(patch)
    setPatch({})
  }
  const discard = () => {
    setPatch({})
    setVersion((v) => v + 1)
  }
  return { draft, dirty: Object.keys(patch).length > 0, save, discard, version }
}

// Set by the settings page while it has unsaved changes, so the tab bar can ask before leaving it.
export const unsaved: { discard: (() => void) | null } = { discard: null }

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [s, setS] = useState<Settings | null>(null)
  useEffect(() => {
    AsyncStorage.getItem(KEY)
      .then((raw) => ({ ...DEFAULTS, ...(raw ? JSON.parse(raw) : {}) }))
      .catch(() => DEFAULTS)
      .then((v: Settings) => {
        setBaseUrl(v.serverUrl)
        setS(v)
      })
  }, [])
  // Lifts and variations come from the server, which every device shares. The first device to reach a server
  // that has none sends its own.
  const url = s?.serverUrl
  useEffect(() => {
    if (!url) return
    const pull = () =>
      getLifts()
        .then((remote) =>
          setS((cur) => {
            if (!cur) return cur
            if (!remote) {
              if (cur.customExercises.length || Object.keys(cur.variations).length) putLifts(liftsOf(cur)).catch(() => {})
              return cur
            }
            const next = { ...cur, ...liftsOf(remote) }
            AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {})
            return next
          }),
        )
        .catch(() => {}) // offline: keep this device's copy
    pull()
    const sub = AppState.addEventListener('change', (st) => st === 'active' && pull())
    return () => sub.remove()
  }, [url])
  if (!s) return null
  const update = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch }
    if (patch.serverUrl !== undefined) setBaseUrl(next.serverUrl)
    setS(next)
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {})
    if (patch.customExercises || patch.variations) putLifts(liftsOf(next)).catch(() => {})
  }
  return <SettingsContext.Provider value={{ ...s, update }}>{children}</SettingsContext.Provider>
}

const liftsOf = (x: Lifts): Lifts => ({ customExercises: x.customExercises ?? [], variations: x.variations ?? {} })

export const mainLifts = (s: Settings) => [...EXERCISES, ...s.customExercises]

// The rest after a set of this exercise, s.
export const restSeconds = (s: Settings, exercise?: string) => Math.round((s.liftRest[mainLiftOf(s, exercise) ?? ''] ?? s.restMinutes) * 60)

// The main lift an exercise counts toward, or undefined for one that is neither a main lift nor a variation.
export function mainLiftOf(s: Settings, exercise?: string) {
  if (!exercise) return undefined
  const lift = Object.keys(s.variations).find((l) => s.variations[l].some((v) => v.name === exercise))
  return lift ?? (mainLifts(s).includes(exercise) ? exercise : undefined)
}

// Sets tagged with their main lift, so variations feed the main lift's constants.
export const withLifts = <T extends { exercise?: string }>(s: Settings, sets: T[]) =>
  sets.map((x) => ({ ...x, lift: mainLiftOf(s, x.exercise) ?? x.exercise }))

// Weights are stored in kg; these convert to and from the display unit.
export const showLoad = (s: Settings, kg: number) => (s.units === 'lb' ? kgToLb(kg) : kg)
export const toKg = (s: Settings, shown: number) => (s.units === 'lb' ? shown / kgToLb(1) : shown)
