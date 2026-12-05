import { File, Paths } from 'expo-file-system'
import * as MediaLibrary from 'expo-media-library'
import * as Gallery from 'expo-media-library/legacy'
import * as Sharing from 'expo-sharing'
import { renderedUrl } from './api'

// Saving and sharing videos. gallery.web.ts is the browser version, which goes through the share sheet.

// The app saves each in-app recording to the gallery by itself when the set stops.
export const autoSave = true
// Asked before a set starts, not mid-set.
export const prepareGallery = () => Gallery.requestPermissionsAsync(true).then(() => {}, () => {})

export async function saveToGallery(uri: string) {
  if (!(await Gallery.requestPermissionsAsync(true)).granted) throw new Error('Gallery permission denied')
  await Gallery.createAssetAsync(uri)
}

export type Progress = (fraction: number) => void

const STALL_MS = 30_000 // no bytes for this long: give up instead of spinning forever

// The original video is several times the size of a render, so the download reports how far it got
// and is cancelled when it stops moving.
async function download(id: string, url = renderedUrl(id), onProgress?: Progress) {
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
    const file = await File.downloadFileAsync(url, new File(Paths.cache, `vitesse-${id}.mp4`), {
      idempotent: true,
      signal: abort.signal,
      onProgress: ({ bytesWritten, totalBytes }) => {
        kick()
        if (totalBytes > 0) onProgress?.(bytesWritten / totalBytes)
      },
    })
    return file.uri
  } catch (e) {
    if (stalled) throw new Error('The video download stopped. Check the connection and try again.')
    throw e
  } finally {
    clearTimeout(timer)
  }
}

// Each returns a short message to show, or '' for none.
// url: another video of the set to use instead of the render, e.g. the original.
export async function saveRendered(id: string, url?: string, onProgress?: Progress) {
  if (!(await MediaLibrary.requestPermissionsAsync(true)).granted) throw new Error('Gallery permission denied')
  await MediaLibrary.Asset.create(await download(id, url, onProgress))
  return 'Saved to gallery'
}
export async function shareRendered(id: string, url?: string, onProgress?: Progress) {
  await Sharing.shareAsync(await download(id, url, onProgress))
  return ''
}
// The original recording kept on the device, offered on the set page where it isn't saved by itself (web).
export const saveOriginal: ((id: string) => Promise<string>) | null = null
