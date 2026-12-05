import { useState } from 'react'
import { Text } from 'react-native'
import { getBaseUrl, getStatus, setBaseUrl } from '../../services/api'
import { useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Button, Card, CardTitle, Field } from '../ui'

// The server's URL and a connection test.
export function ServerCard() {
  const s = useSettings()
  const [url, setUrl] = useState(s.serverUrl)
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null)
  const [testing, setTesting] = useState(false)

  const test = async () => {
    const prev = getBaseUrl() // the saved URL, not the unsaved draft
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
    <Card style={{ gap: 12 }}>
      <CardTitle>Server</CardTitle>
      <Field label="Server URL" value={url} onChangeText={(v) => (setUrl(v), v.trim() && s.update({ serverUrl: v.trim() }))} autoCapitalize="none" autoCorrect={false} keyboardType="url" />
      <Button title="Test connection" variant="secondary" busy={testing} onPress={test} />
      {result && <Text style={{ color: result.ok ? t.accent : t.danger }}>{result.text}</Text>}
    </Card>
  )
}
