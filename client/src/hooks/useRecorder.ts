import { useRouter } from 'expo-router'
import { useRef, useState, type RefObject } from 'react'
import type { CameraHandle } from '../components/media/Camera'
import { autoSave, prepareGallery, saveToGallery } from '../services/gallery'
import { getStatus, startSet, stopSet } from '../services/api'
import { addPending, pendingUri, uploadPending } from '../services/uploads'
import { restSeconds, toKg, useSettings, type Hold } from '../lib/settings'
import { useTimer } from '../lib/timer'

// How far the server turns the video (degrees counterclockwise) for each way of holding the phone.
const TURN: Record<Hold, number> = { portrait: 0, left: 90, right: 270 }

// keepOriginal: save this set's original video to the gallery.
export type SetSetup = { exercise: string; learn: boolean; load: string; keepOriginal: boolean }

// Starts and stops a set on the server, filming it with the camera when it is on and ready (camOk).
// The phone keeps the video and uploads it after the set; the set screen opens on stop, and the rest timer starts
// if the settings say so.
export function useRecorder(cam: RefObject<CameraHandle | null>, camOk: boolean, onStarted: () => void) {
  const settings = useSettings()
  const router = useRouter()
  const timer = useTimer()
  const [recording, setRecording] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const run = useRef<{ id: string; video: Promise<string | undefined>; stopped: boolean; keepOriginal: boolean; exercise?: string }>(null)

  // The server keeps recording while the app is in the background or was closed, so pick that set up again.
  const resume = (session: string) => {
    if (run.current?.id === session) return
    run.current = { id: session, video: Promise.resolve(undefined), stopped: true, keepOriginal: false }
    setRecording(true)
  }

  async function start({ exercise, learn, load, keepOriginal }: SetSetup) {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await getStatus() // unreachable server: fail before the camera starts recording
      if (camOk && keepOriginal && autoSave) await prepareGallery() // asked now, not mid-set
      const video = camOk
        ? cam.current!.record().then(
            (uri) => uri,
            () => (setNotice('Recording failed mid-set. The data is kept, without video.'), undefined),
          )
        : Promise.resolve(undefined)
      // The screen stays upright, so a landscape set is filmed sideways and the server turns the video. A browser that
      // turned with the phone already films landscape.
      const rotate = camOk && !cam.current!.landscape() ? TURN[settings.hold] : 0
      let id: string
      try {
        id = (await startSet({ exercise, learn, load_kg: load ? toKg(settings, parseFloat(load)) : null, offset: settings.offset, rotate })).id
      } catch (e) {
        cam.current?.stop()
        throw e
      }
      run.current = { id, video, stopped: false, keepOriginal, exercise }
      onStarted()
      setRecording(true)
    } catch (e) {
      setError(`Could not connect. Check your internet connection and that the tracker is on. (${(e as Error).message})`)
    }
    setBusy(false)
  }

  async function stop() {
    const r = run.current!
    setBusy(true)
    setError('')
    try {
      let saved: Promise<unknown> = Promise.resolve()
      if (!r.stopped) {
        cam.current?.stop()
        const uri = await r.video
        if (uri) {
          await addPending(r.id, uri).catch(() => setNotice('Could not keep the video on the phone.'))
          const kept = pendingUri(r.id)
          // The full, uncut video goes to the gallery before the upload removes the phone's working copy.
          if (kept && r.keepOriginal && autoSave) saved = saveToGallery(kept).catch(() => setNotice('Could not save the video to your gallery.'))
        }
        r.stopped = true
      }
      await stopSet(r.id)
      setRecording(false)
      if (settings.restAutoStart) timer.start(restSeconds(settings, r.exercise))
      router.push(`/set/${r.id}`)
      saved.finally(() => uploadPending(r.id))
    } catch (e) {
      setError(`Could not stop the set: ${(e as Error).message}`)
    }
    setBusy(false)
  }

  return { recording, busy, error, notice, start, stop, resume }
}
