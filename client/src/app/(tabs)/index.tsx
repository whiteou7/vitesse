import { useFocusEffect } from 'expo-router'
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Camera, type CameraHandle } from '../../components/media/Camera'
import { Button, ErrorCard } from '../../components/ui'
import { LiveVelocity } from '../../components/record/LiveVelocity'
import { RecordToolbar } from '../../components/record/RecordToolbar'
import { SetSetup, type Setup } from '../../components/record/SetSetup'
import { TrackerStatus } from '../../components/record/TrackerStatus'
import { rs } from '../../components/record/styles'
import { useAppActive } from '../../hooks/useAppActive'
import { useKeepAwakeWhile } from '../../hooks/useKeepAwakeWhile'
import { useKeyboardOverlap } from '../../hooks/useKeyboardOverlap'
import { useRecorder } from '../../hooks/useRecorder'
import { useServerStatus } from '../../hooks/useServerStatus'

export default function Record() {
  const settings = useSettings()
  const insets = useSafeAreaInsets()
  const cam = useRef<CameraHandle>(null)
  const root = useRef<ComponentRef<typeof View>>(null)
  const [withSound, setWithSound] = useState(false)
  const [camReady, setCamReady] = useState(false)
  const [setup, setSetup] = useState<Setup>({ lift: 'Squat', variation: '', learn: true, load: '' })
  const [focused, setFocused] = useState(true)
  const fg = useAppActive()
  const kb = useKeyboardOverlap(root) // the panel moves up by this so the keyboard leaves the Record button visible
  // Whether the next set's original video goes to the gallery. Starts from the setting and goes back to it after each set.
  const [keepOriginal, setKeepOriginal] = useState(settings.saveToGallery)

  useFocusEffect(useCallback(() => (setFocused(true), () => (setFocused(false), setCamReady(false))), []))

  const camOk = settings.camera && camReady
  const rec = useRecorder(cam, camOk, () => setStatus(null))
  const [status, setStatus] = useServerStatus(focused && fg, [rec.recording, settings.serverUrl], (st) => {
    if (st.recording && st.session) rec.resume(st.session)
  })
  useKeepAwakeWhile(rec.recording && fg, 'record')
  useEffect(() => {
    if (!rec.recording) setKeepOriginal(settings.saveToGallery)
  }, [rec.recording, settings.saveToGallery])

  const start = () => rec.start({ exercise: setup.variation || setup.lift, learn: setup.learn, load: setup.load, keepOriginal })

  return (
    <View ref={root} style={s.root}>
      {!settings.camera ? (
        <Text style={s.placeholder}>Camera off</Text>
      ) : !focused && !rec.recording ? null : (
        <Camera
          ref={cam}
          style={StyleSheet.absoluteFill}
          quality={settings.videoQuality}
          bitrate={settings.videoBitrate}
          onReady={() => setCamReady(true)}
          onSound={setWithSound}
          unavailable={(why) => (
            <Text style={s.placeholder}>{why === 'failed' ? 'Camera not available' : 'Camera access is off'}</Text>
          )}
        />
      )}
      <ScrollView style={StyleSheet.absoluteFill} keyboardShouldPersistTaps="handled" contentContainerStyle={[s.overlay, { paddingTop: insets.top + 12, paddingBottom: 16 + kb, paddingLeft: 16 + insets.left, paddingRight: 16 + insets.right }]}>
        {/* Status and camera mode at the top, the rest at the bottom, so the camera view stays clear. */}
        <View style={[rs.row, { flexWrap: 'nowrap', justifyContent: 'space-between', marginBottom: 'auto' }]}>
          <TrackerStatus status={status} recording={rec.recording} />
          <RecordToolbar recording={rec.recording} keepOriginal={keepOriginal} onKeepOriginal={setKeepOriginal} />
        </View>
        {rec.recording && settings.camera && !withSound && <Text style={[rs.text, rs.panel]}>No sound: microphone access is off</Text>}
        {rec.recording && <LiveVelocity status={status} />}
        {!!rec.notice && <Text style={{ color: t.danger }}>{rec.notice}</Text>}
        {!!rec.error && <ErrorCard message={rec.error} onRetry={rec.recording ? rec.stop : start} />}
        {!rec.recording ? (
          <SetSetup setup={setup} onChange={setSetup} busy={rec.busy} onRecord={start} />
        ) : (
          <Button title="Stop set" variant="danger" busy={rec.busy} onPress={rec.stop} style={{ minHeight: 64 }} />
        )}
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: t.bg },
  placeholder: { color: t.textMuted, textAlign: 'center', marginTop: 120, paddingHorizontal: 32 },
  overlay: { flexGrow: 1, justifyContent: 'flex-end', gap: 12, paddingHorizontal: 16 },
})
