import { useRef, useState } from 'react'
import { clockSkew, getStatus } from '../../services/api'
import { placeVideo, repSpan } from '../../lib/metrics'
import { readBlob, videoTime } from '../../lib/videoTime'
import type { AddVideoProps } from './AddVideo' // types only: './AddVideo' is this file on the web
import { Button } from '../ui'

// How long a video is, from the browser itself, for files without an mvhd box (WebM).
const probeDuration = (url: string) =>
  new Promise<number | null>((resolve) => {
    const v = document.createElement('video')
    v.preload = 'metadata'
    v.onloadedmetadata = () => resolve(Number.isFinite(v.duration) ? v.duration : null)
    v.onerror = () => resolve(null)
    v.src = url
  })

// Browser version: the phone's file picker (Photos, Take Video or Files on iPhone). The video's recorded time
// comes from its own metadata, since the picker doesn't give the capture date; Sync fine-tunes it.
export function AddVideo({ set, busy, onAttach, onError }: AddVideoProps) {
  const input = useRef<HTMLInputElement>(null)
  const [reading, setReading] = useState(false)
  const picked = async (file: File | undefined) => {
    if (!file) return
    setReading(true)
    try {
      await getStatus().catch(() => {}) // measures how far the phone's clock is from the server's
      const meta = await videoTime(readBlob(file), file.size).catch(() => ({ created: null, duration: null, source: null }))
      const url = URL.createObjectURL(file)
      const duration = meta.duration ?? (await probeDuration(url)) ?? 0
      const span = repSpan(set)
      let start: number | null = null
      let note = ''
      if (meta.created != null) {
        // The iPhone's date is when filming started. mvhd may mark the start or the end depending on the phone,
        // so that one is placed whichever way covers more of the reps.
        const stamp = meta.created + clockSkew()
        const at = meta.source === 'apple' ? { start: stamp, covered: Math.min(stamp + duration, span[1]) - Math.max(stamp, span[0]) } : placeVideo(stamp, duration, ...span)
        start = at.start
        note = at.covered > 0
          ? 'Lined up using the time the video was recorded. Check it against a rep and use Sync if it is off.'
          : 'The video\'s recorded time doesn\'t match this set. Line it up with Sync.'
      } else if (file.lastModified && Math.abs(file.lastModified / 1000 - Date.now() / 1000) > 120) {
        // A date well before now is the file's own (picked from Files); just now means the picker made it up.
        const at = placeVideo(file.lastModified / 1000 + clockSkew(), duration, ...span)
        start = at.start
        note = at.covered > 0 ? 'Lined up using the file date. Use Sync to fine-tune it.' : 'The video\'s time doesn\'t match this set. Line it up with Sync.'
      } else note = 'This video has no recorded time, so line it up with Sync.'
      onAttach(url, start, note)
    } catch (e) {
      onError(e)
    }
    setReading(false)
  }
  return (
    <>
      <Button title="Add video from gallery" variant="secondary" busy={reading || busy} onPress={() => input.current?.click()} />
      <input
        ref={input}
        type="file"
        accept="video/*"
        style={{ display: 'none' }}
        onChange={(e) => {
          picked(e.target.files?.[0])
          e.target.value = '' // the same file can be picked again
        }}
      />
    </>
  )
}
