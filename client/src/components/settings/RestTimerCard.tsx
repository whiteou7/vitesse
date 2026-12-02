import { Text, View } from 'react-native'
import { mainLifts, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Card, CardTitle, Chip } from '../ui'
import { NumField } from './NumField'

// The rest timer's length, one per main lift, and whether it starts by itself when a set stops.
export function RestTimerCard() {
  const s = useSettings()
  return (
    <Card style={{ gap: 12 }}>
      <CardTitle>Rest timer</CardTitle>
      <NumField label="Rest (min)" value={s.restMinutes} min={0.25} max={30} onChange={(restMinutes) => s.update({ restMinutes })} />
      {mainLifts(s).map((l) => (
        <NumField key={l} label={`${l} (min)`} value={s.liftRest[l] ?? s.restMinutes} min={0.25} max={30} onChange={(m) => s.update({ liftRest: { ...s.liftRest, [l]: m } })} />
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: t.text, flex: 1 }}>Auto-start after a set</Text>
        <Chip label={s.restAutoStart ? 'On' : 'Off'} selected={s.restAutoStart} onPress={() => s.update({ restAutoStart: !s.restAutoStart })} />
      </View>
    </Card>
  )
}
