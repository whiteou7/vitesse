import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { clock, useTimeLeft, useTimer } from '../../lib/timer'
import { Button, Card } from '../../components/ui'

const STEPS = [15, 30, 60] // s taken off or added by the step buttons

// The rest timer between sets.
export default function Timer() {
  const settings = useSettings()
  const tm = useTimer()
  const left = useTimeLeft()
  const main = tm.kind === 'running' ? 'Pause' : tm.kind === 'paused' ? 'Resume' : tm.kind === 'done' ? 'Start again' : 'Start'
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }}>
      <Card style={{ gap: 16, alignItems: 'center' }}>
        <Text
          accessibilityRole="timer"
          accessibilityLabel={`${Math.floor(left / 60)} minutes ${left % 60} seconds left`}
          style={[s.clock, { color: tm.kind === 'done' ? t.warn : tm.kind === 'running' ? t.accent : t.text }]}
        >
          {clock(left)}
        </Text>
        <View style={s.row}>
          {STEPS.map((x) => (
            <Button key={x} title={`−${x}s`} variant="secondary" disabled={tm.kind === 'done' || left <= 0} onPress={() => tm.adjust(-x)} style={s.step} />
          ))}
        </View>
        <View style={s.row}>
          {STEPS.map((x) => (
            <Button key={x} title={`+${x}s`} variant="secondary" disabled={tm.kind === 'done'} onPress={() => tm.adjust(x)} style={s.step} />
          ))}
        </View>
      </Card>
      <Button title={main} onPress={tm.toggle} style={{ minHeight: 64 }} />
      <Button title="Reset" variant="secondary" disabled={tm.kind === 'idle' && left === Math.round(settings.restMinutes * 60)} onPress={tm.reset} />
    </ScrollView>
  )
}

const s = StyleSheet.create({
  clock: { fontFamily: t.mono, fontSize: 88, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8, alignSelf: 'stretch' },
  step: { flex: 1 },
})
