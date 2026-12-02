import { useEffect, useState } from 'react'
import { chunkUrl, uploadState } from './api'
import type { UploadState } from './uploads'

export type { UploadState } from './uploads'

// Browser version of uploads.ts. Pending videos are Blobs, kept in IndexedDB until the upload succeeds
// so a reload or a closed tab doesn't lose them, and sent in the same 16 MB pieces.
const CHUNK = 16 * 1024 * 1024
const TRIES = 4 // per chunk
const STALL_MS = 20_000 // no progress this long: drop the piece and retry
const blobs: Record<string, Blob> = {} // pending
const urls: Record<string, string> = {} // object URLs of the pending blobs, for the player
const kept: Record<string, Blob> = {} // uploaded this visit, still offered for saving to Photos
const live: Record<string, UploadState> = {}
const tasks: Record<string, { xhr?: XMLHttpRequest; cancelled: boolean }> = {}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

const DB = 'vbt-uploads'
const STORE = 'pending'
let dbp: Promise<IDBDatabase> | null = null
const db = () =>
  (dbp ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => req.result.createObjectStore(STORE)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  }))
const tx = <T,>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
  db().then(
    (d) =>
      new Promise<T>((resolve, reject) => {
        const r = fn(d.transaction(STORE, mode).objectStore(STORE))
        r.onsuccess = () => resolve(r.result)
        r.onerror = () => reject(r.error)
      }),
  )

function track(id: string, blob: Blob) {
  if (urls[id]) URL.revokeObjectURL(urls[id])
  blobs[id] = blob
  urls[id] = URL.createObjectURL(blob)
}
function forget(id: string) {
  if (urls[id]) URL.revokeObjectURL(urls[id])
  delete blobs[id]
  delete urls[id]
  delete live[id]
  tx('readwrite', (s) => s.delete(id)).catch(() => {})
}

// Videos still waiting from an earlier visit.
if (typeof indexedDB !== 'undefined') {
  tx('readonly', (s) => s.getAllKeys())
    .then(async (keys) => {
      for (const k of keys) {
        const b = await tx<Blob>('readonly', (s) => s.get(k))
        if (b && !blobs[String(k)]) track(String(k), b)
      }
      emit()
    })
    .catch(() => {})
}

export const pendingUri = (id: string): string | undefined => urls[id]
export const keptBlob = (id: string): Blob | undefined => kept[id] ?? blobs[id]

// uri: a blob: URL (a recording, or a picked file). The browser never touches the original, so copy is moot.
export async function addPending(id: string, uri: string, _copy = false) {
  const blob = await (await fetch(uri)).blob()
  if (uri.startsWith('blob:')) URL.revokeObjectURL(uri)
  track(id, blob)
  await tx('readwrite', (s) => s.put(blob, id)).catch(() => {}) // full storage: still uploads from memory
  emit()
}

export function removePending(id: string) {
  const t = tasks[id]
  if (t) {
    t.cancelled = true
    t.xhr?.abort()
  }
  forget(id)
  delete kept[id]
  emit()
}

const extOf = (type: string) => (type.includes('webm') ? '.webm' : type.includes('quicktime') ? '.mov' : type.includes('x-m4v') ? '.m4v' : '.mp4')

function put(url: string, body: Blob, onProgress: (sent: number) => void, run: { xhr?: XMLHttpRequest }) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    run.xhr = xhr
    xhr.open('PUT', url)
    xhr.setRequestHeader('Content-Type', 'application/octet-stream')
    // A piece that stops moving is dropped and retried from where the server got to, instead of hanging.
    let stalled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const watch = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        stalled = true
        xhr.abort()
      }, STALL_MS)
    }
    xhr.upload.onprogress = (e) => {
      watch()
      onProgress(e.loaded)
    }
    xhr.onloadend = () => clearTimeout(timer)
    xhr.onload = () => resolve({ status: xhr.status, body: xhr.responseText })
    xhr.onerror = () => reject(new Error('Network error'))
    xhr.onabort = () => reject(new Error(stalled ? 'Upload stalled' : 'Cancelled'))
    watch()
    xhr.send(body)
  })
}

export async function uploadPending(id: string, onProgress?: (fraction: number) => void) {
  const video = blobs[id]
  if (!video || live[id]?.state === 'uploading') return
  const set = (state: UploadState['state'], progress = 0, error?: string) => {
    if (tasks[id]?.cancelled) return
    live[id] = { state, progress, error }
    emit()
  }
  const run: { xhr?: XMLHttpRequest; cancelled: boolean } = { cancelled: false }
  tasks[id] = run
  set('uploading')
  try {
    const total = video.size
    if (!total) throw new Error('The video is empty')
    const ext = extOf(video.type)
    const st = await uploadState(id)
    let sent = st.total === total ? st.received : 0
    let fails = 0
    while (sent < total) {
      if (run.cancelled) return
      const from = sent
      try {
        const res = await put(chunkUrl(id, from, total, ext), video.slice(from, from + CHUNK), (n) => {
          const p = (from + n) / total
          set('uploading', p)
          onProgress?.(p)
        }, run)
        const body = JSON.parse(res.body || '{}')
        if (res.status === 409 && typeof body.received === 'number') sent = body.received
        else if (res.status < 200 || res.status >= 300) throw new Error(body.error || `HTTP ${res.status}`)
        else sent = body.done ? total : body.received
        fails = res.status === 409 ? fails + 1 : 0
        if (fails >= TRIES) throw new Error(body.error || 'Upload out of step with the server')
      } catch (e) {
        if (run.cancelled) return
        if (++fails >= TRIES) throw e
        await new Promise((r) => setTimeout(r, 1000 * 2 ** fails))
      }
    }
    kept[id] = video
    forget(id)
    emit()
  } catch (e) {
    set('failed', 0, e instanceof Error ? e.message : String(e))
  } finally {
    if (tasks[id] === run) delete tasks[id]
  }
}

export function useUploadState(id: string): UploadState {
  const [, tick] = useState(0)
  useEffect(() => {
    const l = () => tick((n) => n + 1)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
  return live[id] ?? { state: blobs[id] ? 'pending' : 'none', progress: 0 }
}
