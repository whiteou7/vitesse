import AsyncStorage from '@react-native-async-storage/async-storage'
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Platform } from 'react-native'
import { setBaseUrl } from './api'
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
  saveToGallery: boolean // keep a copy of each in-app recording in the phone's gallery
  wifiNetworks: WifiNetwork[] // the list last sent to the tracker, so it can be edited and sent again
}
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
}
const KEY = 'settings'

type Ctx = Settings & { update: (patch: Partial<Settings>) => void }
const SettingsContext = createContext<Ctx>({ ...DEFAULTS, update: () => {} })
export const useSettings = () => useContext(SettingsContext)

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
  if (!s) return null
  const update = (patch: Partial<Settings>) => {
    const next = { ...s, ...patch }
    if (patch.serverUrl !== undefined) setBaseUrl(next.serverUrl)
    setS(next)
    AsyncStorage.setItem(KEY, JSON.stringify(next)).catch(() => {})
  }
  return <SettingsContext.Provider value={{ ...s, update }}>{children}</SettingsContext.Provider>
}

export const mainLifts = (s: Settings) => [...EXERCISES, ...s.customExercises]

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
