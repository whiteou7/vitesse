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

const download = async (id: string) => (await File.downloadFileAsync(renderedUrl(id), new File(Paths.cache, `vitesse-${id}.mp4`), { idempotent: true })).uri

// Each returns a short message to show, or '' for none.
export async function saveRendered(id: string) {
  if (!(await MediaLibrary.requestPermissionsAsync(true)).granted) throw new Error('Gallery permission denied')
  await MediaLibrary.Asset.create(await download(id))
  return 'Saved to gallery'
}
export async function shareRendered(id: string) {
  await Sharing.shareAsync(await download(id))
  return ''
}
// The original recording kept on the device, offered on the set page where it isn't saved by itself (web).
export const saveOriginal: ((id: string) => Promise<string>) | null = null
