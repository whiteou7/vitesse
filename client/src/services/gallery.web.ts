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

async function shareUrl(url: string, name: string) {
  let blob = cache.get(url)
  if (!blob) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`Could not get the video (HTTP ${res.status})`)
    blob = await res.blob()
    cache.clear()
    cache.set(url, blob)
  }
  return share(blob, name)
}

export const saveRendered = (id: string, url = renderedUrl(id)) => shareUrl(url, `vitesse-${id}`)
export const shareRendered = saveRendered
// The full recording if this browser still has it, otherwise the server's copy (cut to the reps).
export const saveOriginal: ((id: string) => Promise<string>) | null = (id: string) => {
  const kept = keptBlob(id)
  return kept ? share(kept, `vitesse-${id}-original`) : shareUrl(videoUrl(id), `vitesse-${id}-original`)
}
