import { CameraView, useCameraPermissions, useMicrophonePermissions } from 'expo-camera'
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import type { VideoQuality } from '../../lib/settings'

// The Record screen's camera. Camera.web.tsx is the browser version (getUserMedia + MediaRecorder).
export type CameraHandle = {
  record: () => Promise<string | undefined> // resolves with the video's uri once stop() is called (or the 180 s limit hits)
  stop: () => void
  landscape: () => boolean // the frames already come out landscape (a browser that turned with the phone)
}
export type CameraProps = {
  style?: StyleProp<ViewStyle>
  quality: VideoQuality
  bitrate: number // Mbps
  onReady: () => void
  onSound: (withSound: boolean) => void
  unavailable: (reason: 'denied' | 'failed') => ReactNode // shown in place of the camera
}

export const Camera = forwardRef<CameraHandle, CameraProps>(function Camera({ style, quality, bitrate, onReady, onSound, unavailable }, ref) {
  const cam = useRef<CameraView>(null)
  const [perm, askPerm] = useCameraPermissions()
  const [mic, askMic] = useMicrophonePermissions()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!perm) return
    if (!perm.granted && perm.canAskAgain) askPerm()
    else if (perm.granted && mic && !mic.granted && mic.canAskAgain) askMic()
  }, [perm, mic])
  const withSound = !!mic?.granted
  useEffect(() => onSound(withSound), [withSound])
  useImperativeHandle(ref, () => ({
    record: () => cam.current!.recordAsync({ maxDuration: 180 }).then((r) => r?.uri),
    stop: () => cam.current?.stopRecording(),
    landscape: () => false, // the app stays upright, so the camera films upright
  }))
  if (!perm?.granted) return unavailable('denied')
  if (failed) return unavailable('failed')
  return (
    <CameraView
      ref={cam}
      style={style}
      mode="video"
      mute={!withSound}
      facing="back"
      videoQuality={quality}
      videoBitrate={bitrate * 1_000_000}
      onCameraReady={onReady}
      onMountError={() => setFailed(true)}
    />
  )
})
