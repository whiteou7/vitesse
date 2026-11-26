import { Text, View } from 'react-native'
import type { SetFields, SetFull } from '../../services/api'
import { rpeRange } from '../../lib/metrics'
import { toKg, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Card, Field, LearningChip } from '../ui'

// The set's lift, load, felt RPE, learning switch and notes; each saves when you leave the field.
export function SetDetailsCard({ set, load, rpe, onLoad, onRpe, save }: {
  set: SetFull
  load: string
  rpe: string
  onLoad: (v: string) => void
  onRpe: (v: string) => void
  save: (fields: SetFields) => void
}) {
  const settings = useSettings()
  const learn = set.learn !== false
  const felt = +rpe.replace(',', '.')
  return (
    <Card style={{ gap: 12 }}>
      <Field label="Lift" defaultValue={set.exercise ?? ''} maxLength={40} onEndEditing={(e) => save({ exercise: e.nativeEvent.text })} />
      <Field
        label={`Load (${settings.units})`}
        value={load}
        keyboardType="decimal-pad"
        onChangeText={onLoad}
        onEndEditing={() => save({ load_kg: load && !isNaN(+load) ? toKg(settings, +load) : null })}
      />
      <Field
        label={`RPE felt${rpe && felt >= 1 && felt <= 10 ? ` (${rpeRange(felt)})` : ' (how hard it felt, 1-10)'}`}
        value={rpe}
        keyboardType="decimal-pad"
        onChangeText={onRpe}
        onEndEditing={() => save({ rpe: rpe.trim() && !isNaN(felt) ? felt : null })}
      />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: t.textMuted, flex: 1 }}>
          Learning
        </Text>
        <LearningChip on={learn} onPress={() => save({ learn: !learn })} />
      </View>
      <Field label="Notes" defaultValue={set.notes ?? ''} maxLength={500} multiline onEndEditing={(e) => save({ notes: e.nativeEvent.text })} />
    </Card>
  )
}
