import { View } from 'react-native'
import { useSettings } from '../../lib/settings'
import { Card, CardTitle, Chip } from '../ui'
import { NumField } from './NumField'

// kg or lb, and the sync offset new sets start with.
export function UnitsCard() {
  const s = useSettings()
  return (
    <Card style={{ gap: 12 }}>
      <CardTitle>Units</CardTitle>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {(['kg', 'lb'] as const).map((u) => <Chip key={u} label={u} selected={s.units === u} onPress={() => s.update({ units: u })} />)}
      </View>
      <NumField label="Default sync offset (s)" value={s.offset} min={-5} max={5} onChange={(offset) => s.update({ offset })} />
    </Card>
  )
}
