import { renderedUrl, videoUrl } from './api'
import { keptBlob } from './uploads.web'

// Browsers can't write to the photo library. On a phone the share sheet can ("Save Video" on iPhone),
// elsewhere the file downloads. The share sheet only opens straight from a tap, so a file that had to be
// fetched first may need a second tap, which then opens it at once from the cache.

export const autoSave = false
export const prepareGallery = async () => {}
export async function saveToGallery(_uri: string) {}

const cache = new Map<string, Blob>() // one file, the last one fetched
const extOf = (type: string) => (type.includes('webm') ? '.webm' : type.includes('quicktime') ? '.mov' : '.mp4')

async function share(blob: Blob, name: string) {
  const file = new File([blob], name + extOf(blob.type), { type: blob.type || 'video/mp4' })
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] })
      return ''
    } catch (e) {
      const n = (e as Error).name
      if (n === 'AbortError') return '' // closed the share sheet
      if (n === 'NotAllowedError') return 'The video is ready. Tap again to save or share it.'
      throw e
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = file.name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000)
  return 'Downloaded'
}

export type Progress = (fraction: number) => void

const STALL_MS = 30_000 // no bytes for this long: give up instead of spinning forever

// Reads the video in pieces so the button can show how far it got, and stops when it stalls.
async function fetchVideo(url: string, onProgress?: Progress) {
  const abort = new AbortController()
  let stalled = false
  let timer: ReturnType<typeof setTimeout> | undefined
  const kick = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      stalled = true
      abort.abort()
    }, STALL_MS)
  }
  kick()
  try {
    const res = await fetch(url, { signal: abort.signal })
    if (!res.ok) throw new Error(`Could not get the video (HTTP ${res.status})`)
    const total = Number(res.headers.get('content-length')) || 0
    const type = res.headers.get('content-type') || 'video/mp4'
    if (!res.body) return await res.blob()
    const reader = res.body.getReader()
    const parts: BlobPart[] = []
    let got = 0
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      kick()
      parts.push(value)
      got += value.byteLength
      if (total) onProgress?.(got / total)
    }
    return new Blob(parts, { type })
  } catch (e) {
    if (stalled) throw new Error('The video download stopped. Check the connection and try again.')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

async function shareUrl(url: string, name: string, onProgress?: Progress) {
  let blob = cache.get(url)
  if (!blob) {
    blob = await fetchVideo(url, onProgress)
    cache.clear()
    cache.set(url, blob)
  }
  return share(blob, name)
}

export const saveRendered = (id: string, url = renderedUrl(id), onProgress?: Progress) => shareUrl(url, `vitesse-${id}`, onProgress)
export const shareRendered = saveRendered
// The full recording if this browser still has it, otherwise the server's copy (cut to the reps).
export const saveOriginal: ((id: string) => Promise<string>) | null = (id: string) => {
  const kept = keptBlob(id)
  return kept ? share(kept, `vitesse-${id}-original`) : shareUrl(videoUrl(id), `vitesse-${id}-original`)
}
