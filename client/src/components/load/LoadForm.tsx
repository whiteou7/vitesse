import { View } from 'react-native'
import type { LoadInputs } from '../../lib/loadPlan'
import { useSettings } from '../../lib/settings'
import { Card, CardTitle, Field } from '../ui'

const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const
const cell = { flexGrow: 1, flexBasis: 90 }

// Have: the last warmup's weight, reps and felt RPE. Want: the main set's reps and target RPE.
export function LoadForm({ value, onChange }: { value: LoadInputs; onChange: (f: (prev: LoadInputs) => LoadInputs) => void }) {
  const settings = useSettings()
  const field = (key: keyof LoadInputs) => ({ value: value[key], onChangeText: (v: string) => onChange((p) => ({ ...p, [key]: v })) })
  return (
    <Card style={{ gap: 12 }}>
      <CardTitle>Have</CardTitle>
      <View style={row}>
        <Field style={cell} label={`Weight (${settings.units})`} keyboardType="decimal-pad" {...field('w')} />
        <Field style={cell} label="Reps" keyboardType="number-pad" {...field('reps')} />
        <Field style={cell} label="RPE felt" keyboardType="decimal-pad" {...field('rpe')} />
      </View>
      <CardTitle>Want</CardTitle>
      <View style={row}>
        <Field style={cell} label="Reps" keyboardType="number-pad" {...field('toReps')} />
        <Field style={cell} label="Target RPE" keyboardType="decimal-pad" {...field('toRpe')} />
      </View>
    </Card>
  )
}
