import { useEffect, useState } from 'react'

// What uploads.ts (Android) and uploads.web.ts (browser) share: the upload state, its listeners, and the loop
// that sends a video in pieces and resumes where the server got to.
export type UploadState = { state: 'none' | 'pending' | 'uploading' | 'failed'; progress: number; error?: string }
// Cloudflare refuses request bodies over 100 MB, so the video goes up in pieces. 16 MB also keeps each
// request well inside Cloudflare's 100 s limit on a slow connection. The bytes are sent as they are.
export const CHUNK = 16 * 1024 * 1024
export const STALL_MS = 20_000 // no progress this long: drop the piece and retry
const TRIES = 4 // per chunk

const listeners = new Set<() => void>()
export const emit = () => listeners.forEach((l) => l())

// Re-renders the caller whenever any upload changes.
export function useUploadsChanged() {
  const [, tick] = useState(0)
  useEffect(() => {
    const l = () => tick((n) => n + 1)
    listeners.add(l)
    return () => void listeners.delete(l)
  }, [])
}

// Sends bytes from `sent` to `total`, one piece per send(from) call, which resolves with the server's reply.
// Returns false when cancelled, throws after TRIES failures in a row.
export async function sendChunks(
  sent: number,
  total: number,
  run: { cancelled: boolean },
  send: (from: number) => Promise<{ status: number; body: string }>,
  wait = (ms: number) => new Promise((r) => setTimeout(r, ms)),
) {
  let fails = 0
  while (sent < total) {
    if (run.cancelled) return false
    try {
      const res = await send(sent)
      const body = JSON.parse(res.body || '{}')
      if (res.status === 409 && typeof body.received === 'number') sent = body.received // out of step, go from where the server is
      else if (res.status < 200 || res.status >= 300) throw new Error(body.error || `HTTP ${res.status}`)
      else sent = body.done ? total : body.received
      fails = res.status === 409 ? fails + 1 : 0
      if (fails >= TRIES) throw new Error(body.error || 'Upload out of step with the server')
    } catch (e) {
      if (run.cancelled) return false
      if (++fails >= TRIES) throw e
      await wait(1000 * 2 ** fails)
    }
  }
  return true
}
