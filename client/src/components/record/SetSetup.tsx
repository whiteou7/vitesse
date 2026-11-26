import { View } from 'react-native'
import { useSettings } from '../../lib/settings'
import { Button, Field, LearningChip, LiftPicker } from '../ui'
import { rs } from './styles'

export type Setup = { lift: string; variation: string; learn: boolean; load: string } // variation '' records the main lift itself

// What the next set is: the lift or variation, the load and whether it trains the lift, and the Record button.
export function SetSetup({ setup, onChange, busy, onRecord }: {
  setup: Setup
  onChange: (next: Setup) => void
  busy: boolean
  onRecord: () => void
}) {
  const settings = useSettings()
  const { lift, variation, learn, load } = setup
  return (
    <View style={[rs.panel, { gap: 8 }]}>
      <LiftPicker
        lift={lift}
        variation={variation}
        onChange={(l, v) =>
          onChange({ ...setup, lift: l, variation: v, learn: (settings.variations[l] ?? []).find((x) => x.name === v)?.learn ?? true })
        }
      />
      <View style={[rs.row, { flexWrap: 'nowrap', alignItems: 'flex-end' }]}>
        <Field style={{ width: 110 }} label={`Load (${settings.units})`} value={load} onChangeText={(v) => onChange({ ...setup, load: v })} keyboardType="decimal-pad" />
        <LearningChip on={learn} onPress={() => onChange({ ...setup, learn: !learn })} />
        <Button title="Record" busy={busy} onPress={onRecord} style={{ flex: 1 }} />
      </View>
    </View>
  )
}
