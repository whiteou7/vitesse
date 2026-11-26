import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake'
import { useFocusEffect, useRouter } from 'expo-router'
import * as ScreenOrientation from 'expo-screen-orientation'
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react'
import { AppState, Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { getStatus, startSet, stopSet } from '../../lib/api'
import { toKg, useSettings } from '../../lib/settings'
import { fullReps } from '../../lib/metrics'
import { theme as t } from '../../lib/theme'
import { addPending, pendingUri, uploadPending } from '../../lib/uploads'
import { autoSave, prepareGallery, saveToGallery } from '../../lib/gallery'
import { lockOrientation } from '../../lib/orientation'
import { Camera, type CameraHandle } from '../../components/Camera'
import { Button, Chip, ErrorCard, Field, fmt, InfoButton } from '../../components/ui'
import { LiftPicker } from '../../components/LiftPicker'

const { Orientation: O, OrientationLock: L } = ScreenOrientation
// The exact lock for the way the phone is held now, so the picture can't flip mid-set.
const web = Platform.OS === 'web' // a browser can't lock the screen's rotation: the phone's own rotation picks the shape
const exactLock = (o: ScreenOrientation.Orientation) =>
  o === O.LANDSCAPE_LEFT ? L.LANDSCAPE_LEFT : o === O.LANDSCAPE_RIGHT ? L.LANDSCAPE_RIGHT : L.PORTRAIT_UP

export default function Record() {
  const settings = useSettings()
  const router = useRouter()
  const insets = useSafeAreaInsets()
  const cam = useRef<CameraHandle>(null)
  const [withSound, setWithSound] = useState(false)
  const [landscape, setLandscape] = useState(false)
  const [camKey, setCamKey] = useState(0) // remounting the camera picks up the new screen rotation for the video
  const [camReady, setCamReady] = useState(false)
  const [lift, setLift] = useState('Squat')
  const [variation, setVariation] = useState('') // '' records the main lift itself
  const [learn, setLearn] = useState(true) // whether the set trains the lift's constants
  const [load, setLoad] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [recording, setRecording] = useState(false)
  const [status, setStatus] = useState<Awaited<ReturnType<typeof getStatus>> | null>(null)
  const [focused, setFocused] = useState(true)
  const [fg, setFg] = useState(AppState.currentState === 'active')
  const root = useRef<ComponentRef<typeof View>>(null)
  const [kb, setKb] = useState(0) // how much of this screen the keyboard covers
  const run = useRef<{ id: string; video: Promise<string | undefined>; stopped: boolean }>(null)

  const recordingRef = useRef(false)
  recordingRef.current = recording

  useFocusEffect(useCallback(() => (setFocused(true), () => (setFocused(false), setCamReady(false))), []))

  // Landscape is allowed on this screen only, and never changes while a set is recording.
  useFocusEffect(
    useCallback(() => {
      if (!recordingRef.current) lockOrientation(landscape ? L.LANDSCAPE : L.PORTRAIT_UP).catch(() => {})
      return () => {
        if (!recordingRef.current) lockOrientation(L.PORTRAIT_UP).catch(() => {})
      }
    }, [landscape]),
  )
  useEffect(() => {
    if (web) return
    const sub = ScreenOrientation.addOrientationChangeListener(() => {
      if (recordingRef.current) return
      setCamReady(false)
      setCamKey((k) => k + 1)
    })
    return () => ScreenOrientation.removeOrientationChangeListener(sub)
  }, [])
  useEffect(() => {
    if (recording) ScreenOrientation.getOrientationAsync().then((o) => lockOrientation(exactLock(o))).catch(() => {})
  }, [recording])
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setFg(s === 'active'))
    return () => sub.remove()
  }, [])
  // Android draws edge to edge, so the keyboard covers the Record button unless the panel moves up by the overlap.
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const show = Keyboard.addListener('keyboardDidShow', (e) =>
      root.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => setKb(Math.max(0, y + h - e.endCoordinates.screenY))),
    )
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0))
    return () => (show.remove(), hide.remove())
  }, [])
  // A browser drops the wake lock whenever the page is hidden, so it is taken again on return (fg).
  useEffect(() => {
    if (!recording || !fg) return
    activateKeepAwakeAsync('record').catch(() => {})
    return () => void deactivateKeepAwake('record').catch(() => {})
  }, [recording, fg])

  // One request at a time, 300 ms apart, only while visible.
  useEffect(() => {
    if (!focused || !fg) return
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const tick = async () => {
      try {
        const st = await getStatus()
        if (stop) return
        setStatus(st)
        // The server keeps recording while the app is in the background or was closed, so pick that set up again.
        if (st.recording && st.session && run.current?.id !== st.session) {
          run.current = { id: st.session, video: Promise.resolve(undefined), stopped: true }
          setRecording(true)
        }
      } catch {
        if (!stop) setStatus(null)
      }
      if (!stop) timer = setTimeout(tick, 300)
    }
    tick()
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [recording, focused, fg, settings.serverUrl])

  const camOk = settings.camera && camReady

  async function start() {
    setError('')
    setNotice('')
    setBusy(true)
    try {
      await getStatus() // unreachable server: fail before the camera starts recording
      if (camOk && settings.saveToGallery && autoSave) await prepareGallery() // asked now, not mid-set
      const video = camOk
        ? cam.current!.record().then(
            (uri) => uri,
            () => (setNotice('Recording failed mid-set. The data is kept, without video.'), undefined),
          )
        : Promise.resolve(undefined)
      let id: string
      try {
        id = (await startSet({ exercise: variation || lift, learn, load_kg: load ? toKg(settings, parseFloat(load)) : null, offset: settings.offset })).id
      } catch (e) {
        cam.current?.stop()
        throw e
      }
      run.current = { id, video, stopped: false }
      setStatus(null)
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
          if (kept && settings.saveToGallery && autoSave) saved = saveToGallery(kept).catch(() => setNotice('Could not save the video to your gallery.'))
        }
        r.stopped = true
      }
      await stopSet(r.id)
      setRecording(false)
      recordingRef.current = false
      lockOrientation(L.PORTRAIT_UP).catch(() => {}) // the set page is portrait
      router.push(`/set/${r.id}`)
      saved.finally(() => uploadPending(r.id))
    } catch (e) {
      setError(`Could not stop the set: ${(e as Error).message}`)
    }
    setBusy(false)
  }

  const reps = fullReps({ reps: status?.reps ?? [] })
  const last = reps[reps.length - 1]

  return (
    <View ref={root} style={s.root}>
      {!settings.camera ? (
        <Text style={s.placeholder}>Camera off</Text>
      ) : !focused && !recording ? null : (
        <Camera
          key={camKey}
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
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 'auto' }]}>
          <View style={[s.row, s.panel, { paddingVertical: 8 }]}>
            <View style={[s.dot, { backgroundColor: status?.device_online ? t.accent : t.danger }]} />
            <Text style={s.text}>
              {status?.device_online ? 'Tracker ready' : status ? 'Tracker not connected' : 'No connection'}
              {recording ? ' · recording' : ''}
            </Text>
          </View>
          <View style={s.row}>
            {!recording && settings.camera && !web && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={landscape ? 'Switch to portrait' : 'Switch to landscape'}
                onPress={() => setLandscape(!landscape)}
                style={[s.panel, s.toggle]}
              >
                <Text style={s.text}>⟳ {landscape ? 'Portrait' : 'Landscape'}</Text>
              </Pressable>
            )}
            {!recording && (
              <Pressable
                accessibilityRole="button"
                accessibilityHint="Turns the app's camera on or off. Off: film with your phone's camera app"
                onPress={() => settings.update({ camera: !settings.camera })}
                style={[s.panel, s.toggle]}
              >
                <Text style={s.text}>{settings.camera ? 'Camera on' : 'Camera off'}</Text>
              </Pressable>
            )}
            <InfoButton topic="record" />
          </View>
        </View>
        {recording && settings.camera && !withSound && <Text style={[s.text, s.panel]}>No sound: microphone access is off</Text>}
        {recording && (
          <View style={s.panel}>
            <Text style={[s.big, { color: t.accent }]}>{fmt(Math.max(status?.velocity ?? 0, 0))}</Text>
            <Text style={s.text}>
              m/s · {reps.length} {reps.length === 1 ? 'rep' : 'reps'} · last rep avg <Text style={{ color: t.accent, fontFamily: t.mono }}>{last ? fmt(last.mean_velocity) : '-'}</Text> m/s
            </Text>
          </View>
        )}
        {!!notice && <Text style={{ color: t.danger }}>{notice}</Text>}
        {!!error && <ErrorCard message={error} onRetry={recording ? stop : start} />}
        {!recording ? (
          <View style={[s.panel, { gap: 8 }]}>
            <LiftPicker
              lift={lift}
              variation={variation}
              onChange={(l, v) => {
                setLift(l)
                setVariation(v)
                setLearn((settings.variations[l] ?? []).find((x) => x.name === v)?.learn ?? true)
              }}
            />
            <View style={[s.row, { flexWrap: 'nowrap', alignItems: 'flex-end' }]}>
              <Field style={{ width: 110 }} label={`Load (${settings.units})`} value={load} onChangeText={setLoad} keyboardType="decimal-pad" />
              <Chip label={learn ? 'Learning on' : 'Learning off'} selected={learn} onPress={() => setLearn(!learn)} />
              <Button title="Record" busy={busy} onPress={start} style={{ flex: 1 }} />
            </View>
          </View>
        ) : (
          <Button title="Stop set" variant="danger" busy={busy} onPress={stop} style={{ minHeight: 64 }} />
        )}
      </ScrollView>
    </View>
  )
}

const s = StyleSheet.create({
  root: { flex: 1, backgroundColor: t.bg },
  placeholder: { color: t.textMuted, textAlign: 'center', marginTop: 120, paddingHorizontal: 32 },
  overlay: { flexGrow: 1, justifyContent: 'flex-end', gap: 12, paddingHorizontal: 16 },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  text: { color: t.text, fontSize: 14 },
  big: { fontFamily: t.mono, fontSize: 72, fontWeight: '700' },
  panel: { backgroundColor: 'rgba(13,14,17,0.8)', borderColor: t.border, borderWidth: 1, borderRadius: t.radius, padding: 12 },
  toggle: { minHeight: 48, justifyContent: 'center', paddingVertical: 8 },
})

