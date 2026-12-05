import type { Rep } from '../lib/metrics'

export type Status = {
  reps: Rep[]
  session: string | null
  device_online: boolean
  position: number | null
  velocity: number
  recording: boolean
  now?: number // server clock, s
  tracker?: TrackerHealth | null
}
// The tracker's last health report (firmware statusJson), every 5 s while it is on.
export type TrackerHealth = {
  reset: string // why it last started: "power on", "brownout", "crash", "watchdog", ...
  uptime_s: number
  rssi: number // dBm
  joins: number // WiFi joins since it started
  drop_reason: number
  post_fails: number
  post_ms_max: number
  queued: number
  vbat?: number // V, custom PCB only
  vbat_min?: number
  charge?: string
  at: number // server clock, s
}
export type SetFields = { exercise?: string; load_kg?: number | null; rpe?: number | null; notes?: string; offset?: number; excluded?: number[]; learn?: boolean; rotate?: number }
// A set as the server stores it, minus samples.
export type SetSummary = SetFields & {
  id: string
  start: number
  stop?: number
  reps: Rep[]
  has_video: boolean
  has_render: boolean
  video_size?: [number, number] | null // as shown, rotation applied
  video?: string // the served file's name, changes when the video is replaced or cut again
  video_offset?: number // sample time + this = time in the served video (offset minus where the trim starts)
  trim_start?: number // s into the untrimmed video where the served cut starts
}
export type SetFull = SetSummary & { samples: [number, number][]; render_state: string | null } // samples: [t s, position m]

let base = ''
export const setBaseUrl = (url: string) => (base = url.trim().replace(/\/+$/, ''))
export const getBaseUrl = () => base

// Absolute URLs for the video player and for chunked uploads. `version` (the file's name) makes a new cut a new URL.
export const videoUrl = (id: string, version?: string) => `${base}/api/sessions/${id}/video${version ? `?v=${encodeURIComponent(version)}` : ''}`
export const chunkUrl = (id: string, offset: number, total: number, ext = '.mp4') => `${base}/api/sessions/${id}/video/upload?offset=${offset}&total=${total}&ext=${ext}`
export const renderedUrl = (id: string) => `${base}/api/sessions/${id}/rendered.mp4`

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(base + '/api' + path, options)
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || res.statusText)
  return res.json()
}

const send = <T>(method: string, path: string, body?: unknown) =>
  api<T>(path, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body ?? {}) })

let skew = 0 // server clock minus phone clock, s; the phone's clock can be seconds off
export const clockSkew = () => skew
export async function getStatus() {
  const t0 = Date.now()
  const st = await api<Status>('/status')
  const t1 = Date.now()
  if (typeof st.now === 'number' && t1 - t0 < 2000) skew = st.now - (t0 + t1) / 2000
  return st
}
export const startSet = (body: { exercise?: string; load_kg?: number | null; offset?: number; learn?: boolean; rotate?: number } = {}) =>
  send<{ id: string; start: number }>('POST', '/sessions/start', body)
export const stopSet = (id: string) => send<{ id: string; reps: Rep[] }>('POST', `/sessions/${id}/stop`)
export const listSets = () => api<SetSummary[]>('/sessions')
export const getSet = (id: string) => api<SetFull>(`/sessions/${id}`)
export const patchSet = (id: string, fields: SetFields) => send<SetSummary>('PATCH', `/sessions/${id}`, fields)
export const deleteSet = (id: string) => send<{ id: string }>('DELETE', `/sessions/${id}`)
export const deleteVideo = (id: string) => send<SetSummary>('DELETE', `/sessions/${id}/video`)
// How much of a chunked upload the server already has.
export const uploadState = (id: string) => api<{ received: number; total: number | null }>(`/sessions/${id}/video/upload`)
// Starts a background render (202); poll getSet(id).render_state: "running", "failed: ...", "done" or null.
// layout: 'panel' = velocity panel beside the video, 'box' = box in the video's bottom-right corner.
export const renderSet = (id: string, load = '', layout: 'panel' | 'box' = 'panel') =>
  send<{ state: string }>('POST', `/sessions/${id}/render`, { load, layout, background: true })

// The lifter's own lifts and variations, kept on the server so the Android app and the web app share them.
export type Lifts = { customExercises: string[]; variations: Record<string, { name: string; learn: boolean }[]> }
export const getLifts = () => api<Lifts | null>('/lifts')
export const putLifts = (lifts: Lifts) => send<Lifts>('PUT', '/lifts', lifts)
