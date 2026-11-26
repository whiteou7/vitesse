import { useState } from 'react'
import { Text, View } from 'react-native'
import { sendWifi } from '../../services/tracker'
import { useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { addError, credsError, describeReply, withNetwork, type TrackerReply } from '../../lib/wifiCreds'
import { Button, Card, CardTitle, ErrorText, Field } from '../ui'

// The WiFi networks the tracker joins, sent to it over Bluetooth. Not on the web: browsers can't use Bluetooth,
// and the settings info explains the tracker's hotspot.
export function TrackerWifiCard() {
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
      <CardTitle>Tracker WiFi</CardTitle>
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
      <ErrorText message={addMsg} />
      <Button title="Send list to tracker" busy={sending} disabled={!list.length} onPress={send} />
      {result && <Text style={{ color: result.ok ? t.accent : t.danger }}>{result.text}</Text>}
    </Card>
  )
}
