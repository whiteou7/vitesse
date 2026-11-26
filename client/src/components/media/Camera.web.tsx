import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { View } from 'react-native'
import type { CameraHandle, CameraProps } from './Camera'

export type { CameraHandle, CameraProps } from './Camera'

const MAX_MS = 180_000 // same limit as the app's recordAsync
// Safari records MP4 (H.264 + AAC), so it plays everywhere and ffmpeg trims it without re-encoding.
// Chrome on Android also records MP4 in recent versions; older ones fall back to WebM, which the server accepts.
const TYPES = ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']

// Browser camera: getUserMedia for the preview, MediaRecorder for the video. 4K is not offered on the
// web (browsers deliver it unreliably), so 2160p asks for 1080p.
export const Camera = forwardRef<CameraHandle, CameraProps>(function Camera({ style, quality, bitrate, onReady, onSound, unavailable }, ref) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const rec = useRef<{ recorder: MediaRecorder; timer: ReturnType<typeof setTimeout> } | null>(null)
  const [fail, setFail] = useState<'denied' | 'failed' | null>(null)
  const [gen, setGen] = useState(0) // bumped to reopen the camera after the browser took it away

  useEffect(() => {
    let alive = true
    const h = quality === '720p' ? 720 : 1080
    const want: MediaTrackConstraints = { facingMode: { ideal: 'environment' }, width: { ideal: Math.round((h * 16) / 9) }, height: { ideal: h }, frameRate: { ideal: 30 } }
    const open = async () => {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') return setFail('failed')
      let s: MediaStream
      let sound = true
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: want, audio: true })
      } catch {
        sound = false // no microphone, or it was refused: film without sound
        try {
          s = await navigator.mediaDevices.getUserMedia({ video: want })
        } catch (e) {
          if (alive) setFail((e as Error).name === 'NotAllowedError' ? 'denied' : 'failed')
          return
        }
      }
      if (!alive) return s.getTracks().forEach((t) => t.stop())
      stream.current = s
      setFail(null)
      onSound(sound)
      const v = video.current
      if (v) {
        v.srcObject = s
        v.play().catch(() => {})
      }
      onReady()
    }
    open()
    return () => {
      alive = false
      if (rec.current?.recorder.state === 'recording') rec.current.recorder.stop()
      stream.current?.getTracks().forEach((t) => t.stop())
      stream.current = null
    }
  }, [quality, gen]) // eslint-disable-line react-hooks/exhaustive-deps

  // iOS stops the camera while the page is in the background; open it again on return (unless recording,
  // where the recording has already ended with what it got).
  useEffect(() => {
    const back = () => {
      if (document.visibilityState !== 'visible' || rec.current) return
      if (stream.current?.getVideoTracks().some((t) => t.readyState === 'ended')) setGen((g) => g + 1)
    }
    document.addEventListener('visibilitychange', back)
    return () => document.removeEventListener('visibilitychange', back)
  }, [])

  useImperativeHandle(ref, () => ({
    record: () =>
      new Promise<string | undefined>((resolve, reject) => {
        const s = stream.current
        if (!s) return reject(new Error('The camera is not ready'))
        const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t))
        const recorder = new MediaRecorder(s, { mimeType, videoBitsPerSecond: bitrate * 1_000_000, audioBitsPerSecond: 128_000 })
        const parts: Blob[] = []
        recorder.ondataavailable = (e) => e.data.size && parts.push(e.data)
        recorder.onstop = () => {
          clearTimeout(rec.current?.timer)
          rec.current = null
          const type = (recorder.mimeType || mimeType || 'video/mp4').split(';')[0]
          resolve(parts.length ? URL.createObjectURL(new Blob(parts, { type })) : undefined)
        }
        recorder.onerror = (e) => {
          rec.current = null
          reject((e as unknown as { error?: Error }).error ?? new Error('Recording failed'))
        }
        recorder.start(1000) // a piece every second, so a long set isn't held as one buffer
        rec.current = { recorder, timer: setTimeout(() => recorder.state === 'recording' && recorder.stop(), MAX_MS) }
      }),
    stop: () => {
      const r = rec.current?.recorder
      if (r && r.state !== 'inactive') r.stop()
    },
    landscape: () => (video.current?.videoWidth ?? 0) > (video.current?.videoHeight ?? 0),
  }))

  if (fail) return unavailable(fail)
  return (
    <View style={[style, { backgroundColor: '#000' }]}>
      <video ref={video} autoPlay muted playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
    </View>
  )
})
