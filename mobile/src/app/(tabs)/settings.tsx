import { useState } from 'react'
import { Platform, ScrollView, Text, View } from 'react-native'
import { getStatus, setBaseUrl } from '../../lib/api'
import { EXERCISES, mainLifts, useSettings, VIDEO_BITRATES, VIDEO_QUALITIES, type Variation } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { sendWifi } from '../../lib/tracker'
import { addError, credsError, describeReply, MAX_NETWORKS, withNetwork, type TrackerReply } from '../../lib/wifiCreds'
import { Button, Card, Chip, Field } from '../../components/ui'

const title = { color: t.text, fontSize: 16, fontWeight: '600' as const }

// Number input that keeps the previous value when the text is not a number.
function NumField({ label, value, min, max, onChange }: {
  label: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  const [text, setText] = useState(String(value))
  const [bad, setBad] = useState(false)
  const edit = (v: string) => {
    setText(v)
    const n = Number(v.trim().replace(',', '.'))
    const ok = v.trim() !== '' && Number.isFinite(n) && n >= min && n <= max
    setBad(!ok)
    if (ok) onChange(n)
  }
  return (
    <View style={{ flex: 1 }}>
      <Field label={label} value={text} onChangeText={edit} onBlur={() => { setText(String(value)); setBad(false) }} keyboardType="numbers-and-punctuation" style={bad ? { opacity: 0.7 } : undefined} />
      {bad && <Text style={{ color: t.danger, fontSize: 12 }}>Enter a number from {min} to {max}</Text>}
    </View>
  )
}

function TrackerWifi() {
  const s = useSettings()
  const list = s.wifiNetworks
  const [ssid, setSsid] = useState('')
  const [password, setPassword] = useState('')
  const [addMsg, setAddMsg] = useState('')
  const [result, setResult] = useState<TrackerReply | null>(null)
  const [sending, setSending] = useState(false)

  const add = () => {
    const name = ssid.trim()
    const replacing = list.some((n) => n.ssid === name)
    const error = replacing ? credsError(name, password) : addError(list, name, password)
    setAddMsg(error ?? '')
    if (error) return
    s.update({ wifiNetworks: withNetwork(list, name, password) })
    setSsid('')
    setPassword('')
  }

  const send = async () => {
    if (!list.length) return setResult({ ok: false, text: 'Add a network first.' })
    setSending(true)
    setResult({ ok: true, text: 'Looking for the tracker. This can take a minute.' })
    try {
      setResult(describeReply(await sendWifi(list)))
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message })
    } finally {
      setSending(false)
    }
  }

  return (
    <Card style={{ gap: 12 }}>
      <Text style={title}>Tracker WiFi</Text>
      <Text style={{ color: t.textMuted }}>
        Save up to {MAX_NETWORKS} networks, such as home and the gym. The tracker joins the strongest one in range. Its Bluetooth is only on for 2 minutes after it starts, and only when it has no WiFi or a weak signal, so send within that time.
      </Text>
      {list.length === 0 && <Text style={{ color: t.textMuted }}>No networks yet.</Text>}
      {list.map((n) => (
        <View key={n.ssid} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: t.text, flex: 1 }}>{n.ssid}{n.password ? '' : ' (open)'}</Text>
          <Button title="Edit" variant="secondary" onPress={() => (setSsid(n.ssid), setPassword(n.password), setAddMsg(''))} />
          <Button title="Remove" variant="secondary" onPress={() => s.update({ wifiNetworks: list.filter((x) => x.ssid !== n.ssid) })} />
        </View>
      ))}
      <Field label="WiFi name" value={ssid} onChangeText={(v) => (setSsid(v), setAddMsg(''))} autoCapitalize="none" autoCorrect={false} />
      <Field label="Password" value={password} onChangeText={(v) => (setPassword(v), setAddMsg(''))} autoCapitalize="none" autoCorrect={false} secureTextEntry />
      <Button title={list.some((n) => n.ssid === ssid.trim()) ? 'Update network' : 'Add network'} variant="secondary" onPress={add} />
      {!!addMsg && <Text style={{ color: t.danger, fontSize: 12 }}>{addMsg}</Text>}
      <Button title="Send list to tracker" busy={sending} disabled={!list.length} onPress={send} />
      {result && <Text style={{ color: result.ok ? t.accent : t.danger }}>{result.text}</Text>}
    </Card>
  )
}

// Browsers can't use Bluetooth, so on the web the tracker's own setup hotspot sets its WiFi.
function TrackerHotspot() {
  return (
    <Card style={{ gap: 12 }}>
      <Text style={title}>Tracker WiFi</Text>
      <Text style={{ color: t.textMuted }}>
        Set the tracker's WiFi from its setup hotspot. When the tracker is in setup, its screen shows Setup and a network named VBT-Tracker-XXXX. Join that network from your phone's WiFi settings (it has no password). The setup page opens by itself, or go to http://192.168.4.1. Save up to {MAX_NETWORKS} networks there, such as home and the gym. The tracker joins the strongest one in range.
      </Text>
      <Text style={{ color: t.textMuted }}>
        Setup turns on by itself for the first 2 minutes after the tracker starts, when it has no saved WiFi, can't join one, or the signal is weak.
      </Text>
    </Card>
  )
}

// Why a new lift or variation name can't be used, or '' when it can.
function nameError(name: string, taken: string[]) {
  if (!name) return 'Enter a name'
  if (name.length > 40) return 'Use 40 characters or fewer'
  return taken.some((x) => x.toLowerCase() === name.toLowerCase()) ? `${name} already exists` : ''
}

function LiftVariations({ lift, taken }: { lift: string; taken: string[] }) {
  const s = useSettings()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const list = s.variations[lift] ?? []
  const save = (next: Variation[]) => s.update({ variations: { ...s.variations, [lift]: next } })
  const add = () => {
    const n = name.trim()
    // A lift added as its own lift (e.g. with the old Record "+ New" button) moves here, keeping its sets.
    const own = s.customExercises.find((x) => x.toLowerCase() === n.toLowerCase())
    if (own && own !== lift && !s.variations[own]?.length) {
      const { [own]: _, ...rest } = s.variations
      s.update({ customExercises: s.customExercises.filter((x) => x !== own), variations: { ...rest, [lift]: [...list, { name: own, learn: true }] } })
      setError('')
      setName('')
      return
    }
    const e = nameError(n, taken)
    setError(e)
    if (e) return
    save([...list, { name: n, learn: true }])
    setName('')
  }
  const custom = !EXERCISES.includes(lift)
  return (
    <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text style={title}>{lift}</Text>
        {custom && (
          <Button
            title="Remove lift"
            variant="secondary"
            onPress={() => {
              const { [lift]: _, ...rest } = s.variations
              s.update({ customExercises: s.customExercises.filter((x) => x !== lift), variations: rest })
            }}
          />
        )}
      </View>
      {list.length === 0 && <Text style={{ color: t.textMuted }}>No variations.</Text>}
      {list.map((v, i) => (
        <View key={v.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: t.text, flex: 1 }}>{v.name}</Text>
          <Chip
            label={v.learn ? 'Learning on' : 'Learning off'}
            selected={v.learn}
            onPress={() => save(list.map((x, j) => (j === i ? { ...x, learn: !x.learn } : x)))}
          />
          <Button title="Remove" variant="secondary" onPress={() => save(list.filter((_, j) => j !== i))} />
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <Field
          style={{ flex: 1 }}
          label={`Add ${lift} variation`}
          value={name}
          onChangeText={(v) => (setName(v), setError(''))}
          maxLength={40}
          returnKeyType="done"
          onSubmitEditing={add}
          placeholder={`e.g. Pause ${lift.toLowerCase()}`}
        />
        <Button title="Add" variant="secondary" onPress={add} />
      </View>
      {!!error && <Text style={{ color: t.danger, fontSize: 12 }}>{error}</Text>}
    </View>
  )
}

function Lifts() {
  const s = useSettings()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const lifts = mainLifts(s)
  const taken = [...lifts, ...Object.values(s.variations).flat().map((v) => v.name)]
  const add = () => {
    const n = name.trim()
    const e = nameError(n, taken)
    setError(e)
    if (e) return
    s.update({ customExercises: [...s.customExercises, n] })
    setName('')
  }
  return (
    <Card style={{ gap: 12 }}>
      <Text style={title}>Lifts and variations</Text>
      <Text style={{ color: t.textMuted }}>
        Add variations such as pause squat, then pick them on the Record page. With learning on, a variation's sets help personalise its main lift's estimates. You can turn learning off for any one set on its page.
      </Text>
      {lifts.map((l) => <LiftVariations key={l} lift={l} taken={taken} />)}
      <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <Field style={{ flex: 1 }} label="Add main lift" value={name} onChangeText={(v) => (setName(v), setError(''))} maxLength={40} returnKeyType="done" onSubmitEditing={add} />
          <Button title="Add" variant="secondary" onPress={add} />
        </View>
        {!!error && <Text style={{ color: t.danger, fontSize: 12 }}>{error}</Text>}
      </View>
    </Card>
  )
}

export default function Settings() {
  const s = useSettings()
  const [url, setUrl] = useState(s.serverUrl)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [testing, setTesting] = useState(false)

  const test = async () => {
    const prev = s.serverUrl
    setTesting(true)
    setBaseUrl(url) // getStatus uses the global base; restore it unless the user saves
    try {
      const st = await getStatus()
      setResult({ ok: true, text: `Connected. ${st.device_online ? 'The tracker is ready.' : 'The tracker is not connected yet.'}` })
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message })
    } finally {
      setBaseUrl(prev)
      setTesting(false)
    }
  }

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      <Card style={{ gap: 12 }}>
        <Text style={title}>Server</Text>
        <Field label="Server URL" value={url} onChangeText={setUrl} autoCapitalize="none" autoCorrect={false} keyboardType="url" onEndEditing={() => url.trim() && s.update({ serverUrl: url.trim() })} />
        <Button title="Test connection" variant="secondary" busy={testing} onPress={test} />
        {result && <Text style={{ color: result.ok ? t.accent : t.danger }}>{result.text}</Text>}
      </Card>
      {Platform.OS === 'web' ? <TrackerHotspot /> : <TrackerWifi />}
      <Card style={{ gap: 12 }}>
        <Text style={title}>Units</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['kg', 'lb'] as const).map((u) => <Chip key={u} label={u} selected={s.units === u} onPress={() => s.update({ units: u })} />)}
        </View>
        <NumField label="Default sync offset (s)" value={s.offset} min={-5} max={5} onChange={(offset) => s.update({ offset })} />
      </Card>
      <Card style={{ gap: 12 }}>
        <Text style={title}>Recording quality</Text>
        <Text style={{ color: t.textMuted }}>
          {Platform.OS === 'web'
            ? 'For filming in the app. Higher settings look better but make bigger files. In a browser the most is 1080p; film 4K with your camera app and add it on the set page.'
            : "For filming in the app. Higher settings look better but make bigger files. A phone that can't film 4K uses its best size."}
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VIDEO_QUALITIES.filter((q) => Platform.OS !== 'web' || q.value !== '2160p').map((q) => <Chip key={q.value} label={q.label} selected={s.videoQuality === q.value} onPress={() => s.update({ videoQuality: q.value })} />)}
        </View>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {VIDEO_BITRATES.map((b) => <Chip key={b} label={`${b} Mbps`} selected={s.videoBitrate === b} onPress={() => s.update({ videoBitrate: b })} />)}
        </View>
        <Text style={{ color: t.textMuted, fontSize: 12 }}>About {Math.round((s.videoBitrate * 60) / 8)} MB per minute.</Text>
        {Platform.OS !== 'web' && ( // a browser can't save by itself; the set page has a Save video to Photos button
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: t.text, flex: 1 }}>Save a copy of each video to the gallery</Text>
          <Chip label={s.saveToGallery ? 'On' : 'Off'} selected={s.saveToGallery} onPress={() => s.update({ saveToGallery: !s.saveToGallery })} />
        </View>
        )}
      </Card>
      <Lifts />
    </ScrollView>
  )
}
