import AsyncStorage from '@react-native-async-storage/async-storage'
import { File, FileMode, Paths, UploadTask, UploadType } from 'expo-file-system'
import { useEffect, useState } from 'react'
import { chunkUrl, uploadState } from './api'

// Pending videos: {set id: local uri} in the document directory (cache can be purged) until the upload succeeds.
export type UploadState = { state: 'none' | 'pending' | 'uploading' | 'failed'; progress: number; error?: string }
const KEY = 'pendingUploads'
// Cloudflare refuses request bodies over 100 MB, so the video goes up in pieces. 16 MB also keeps each
// request well inside Cloudflare's 100 s limit on a slow connection. The bytes are sent as they are.
const CHUNK = 16 * 1024 * 1024
const PIECE = 4 * 1024 * 1024 // read and write the chunk file this much at a time
const TRIES = 4 // per chunk
const STALL_MS = 20_000 // no progress this long: drop the piece and retry
const uris: Record<string, string> = {}
const live: Record<string, UploadState> = {} // uploading / failed; a uri with no entry here is 'pending'
const tasks: Record<string, { task?: UploadTask; cancelled: boolean }> = {}
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const persist = () => AsyncStorage.setItem(KEY, JSON.stringify(uris)).catch(() => {})

AsyncStorage.getItem(KEY)
  .then((raw) => {
    Object.assign(uris, { ...JSON.parse(raw ?? '{}'), ...uris })
    emit()
  })
  .catch(() => {})

export const pendingUri = (id: string): string | undefined => uris[id]

// Moves the recording (copies it, for a gallery video) into the document directory as <id>.mp4 (the server needs
// the .mp4 name) and tracks it. The upload deletes it, so a gallery original must never be moved.
export async function addPending(id: string, uri: string, copy = false) {
  const dest = new File(Paths.document, `${id}.mp4`)
  if (dest.uri !== uri) {
    if (dest.exists) dest.delete()
    await (copy ? new File(uri).copy(dest) : new File(uri).move(dest))
  }
  uris[id] = dest.uri
  persist()
  emit()
}

// Stops an upload and forgets the phone's copy of the video (a gallery original is never touched).
export function removePending(id: string) {
  const t = tasks[id]
  if (t) {
    t.cancelled = true
    t.task?.cancel()
  }
  const uri = uris[id]
  if (uri) {
    try {
      new File(uri).delete()
    } catch {}
  }
  delete uris[id]
  delete live[id]
  persist()
  emit()
}

// Copies bytes [from, from + CHUNK) of the video into a file of its own, which UploadTask sends as the body.
async function cutChunk(src: ReturnType<File['open']>, from: number, dest: File) {
  if (dest.exists) dest.delete()
  dest.create()
  const out = dest.open(FileMode.WriteOnly)
  try {
    src.offset = from
    let n = 0
    while (n < CHUNK) {
      const bytes = await src.readBytes(Math.min(PIECE, CHUNK - n))
      if (!bytes.length) break
      await out.writeBytes(bytes)
      n += bytes.length
    }
  } finally {
    out.close()
  }
}

export async function uploadPending(id: string, onProgress?: (fraction: number) => void) {
  const uri = uris[id]
  if (!uri || live[id]?.state === 'uploading') return
  const set = (state: UploadState['state'], progress = 0, error?: string) => {
    if (tasks[id]?.cancelled) return
    live[id] = { state, progress, error }
    emit()
  }
  const run: { task?: UploadTask; cancelled: boolean } = { cancelled: false }
  tasks[id] = run
  set('uploading')
  const tmp = new File(Paths.cache, `upload-${id}.part`)
  let src: ReturnType<File['open']> | undefined
  try {
    const video = new File(uri)
    const total = video.size ?? 0
    if (!total) throw new Error('The video on the phone is empty')
    const st = await uploadState(id)
    let sent = st.total === total ? st.received : 0 // resume where the server got to
    src = video.open(FileMode.ReadOnly)
    let fails = 0
    while (sent < total) {
      if (run.cancelled) return
      await cutChunk(src, sent, tmp)
      const from = sent
      // A piece that stops moving is dropped and retried from where the server got to, instead of hanging.
      let timer: ReturnType<typeof setTimeout> | undefined
      const watch = () => {
        clearTimeout(timer)
        timer = setTimeout(() => run.task?.cancel(), STALL_MS)
      }
      try {
        watch()
        run.task = new UploadTask(tmp, chunkUrl(id, from, total), {
          httpMethod: 'PUT',
          uploadType: UploadType.BINARY_CONTENT,
          headers: { 'Content-Type': 'application/octet-stream' },
          onProgress: ({ bytesSent }) => {
            watch()
            const p = (from + bytesSent) / total
            set('uploading', p)
            onProgress?.(p)
          },
        })
        const res = await run.task.uploadAsync()
        const body = JSON.parse(res.body || '{}')
        if (res.status === 409 && typeof body.received === 'number') sent = body.received // out of step, go from where the server is
        else if (res.status < 200 || res.status >= 300) throw new Error(body.error || `HTTP ${res.status}`)
        else sent = body.done ? total : body.received
        fails = res.status === 409 ? fails + 1 : 0
        if (fails >= TRIES) throw new Error(body.error || 'Upload out of step with the server')
      } catch (e) {
        if (run.cancelled) return
        if (++fails >= TRIES) throw e
        await new Promise((r) => setTimeout(r, 1000 * 2 ** fails))
      } finally {
        clearTimeout(timer)
      }
    }
    new File(uri).delete()
    delete uris[id]
    delete live[id]
    persist()
    emit()
  } catch (e) {
    set('failed', 0, e instanceof Error ? e.message : String(e))
  } finally {
    src?.close()
    if (tmp.exists) tmp.delete()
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
  return live[id] ?? { state: uris[id] ? 'pending' : 'none', progress: 0 }
}
