import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ScrollView, Text, View } from 'react-native'
import { listSets, type SetSummary } from '../../lib/api'
import { planLoad, rmFit } from '../../lib/metrics'
import { mainLifts, useSettings, withLifts } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Card, Chip, Field, fmt } from '../../components/ui'

const EMPTY = { w: '', reps: '', rpe: '', toReps: '', toRpe: '' }
const num = (v: string) => parseFloat(v.replace(',', '.'))
const title = { color: t.text, fontSize: 16, fontWeight: '600' } as const
const row = { flexDirection: 'row', flexWrap: 'wrap', gap: 8 } as const
const cell = { flexGrow: 1, flexBasis: 90 }

// Plans the main set's load from the last warmup, which usually isn't recorded.
export default function Load() {
  const settings = useSettings()
  const [exercise, setExercise] = useState('Squat')
  const [f, setF] = useState(EMPTY)
  const [hist, setHist] = useState<SetSummary[]>([])
  useFocusEffect(useCallback(() => {
    listSets().then(setHist).catch(() => {}) // without history each lift's starting k is used
  }, []))

  const k = rmFit(withLifts(settings, hist), exercise).k
  const [w, reps, rpe, toReps, toRpe] = [f.w, f.reps, f.rpe, f.toReps, f.toRpe].map(num)
  const filled = Object.values(f).every((v) => v.trim())
  const valid = w > 0 && Number.isInteger(reps) && reps >= 1 && reps <= 30 && rpe >= 1 && rpe <= 10
    && Number.isInteger(toReps) && toReps >= 1 && toReps <= 30 && toRpe >= 5 && toRpe <= 10
  const planned = valid ? planLoad(w, reps, rpe, toReps, toRpe, k) : null
  const step = settings.units === 'lb' ? 5 : 2.5
  const field = (key: keyof typeof EMPTY) => ({ value: f[key], onChangeText: (v: string) => setF((p) => ({ ...p, [key]: v })) })

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {mainLifts(settings).map((n) => <Chip key={n} label={n} selected={n === exercise} onPress={() => setExercise(n)} />)}
      </ScrollView>
      <Card style={{ gap: 12 }}>
        <Text style={title}>Last warmup</Text>
        <View style={row}>
          <Field style={cell} label={`Weight (${settings.units})`} keyboardType="decimal-pad" {...field('w')} />
          <Field style={cell} label="Reps" keyboardType="number-pad" {...field('reps')} />
          <Field style={cell} label="RPE felt" keyboardType="decimal-pad" {...field('rpe')} />
        </View>
        <Text style={title}>Main set</Text>
        <View style={row}>
          <Field style={cell} label="Reps" keyboardType="number-pad" {...field('toReps')} />
          <Field style={cell} label="Target RPE" keyboardType="decimal-pad" {...field('toRpe')} />
        </View>
      </Card>
      <Card style={{ gap: 8 }}>
        {planned != null ? (
          <>
            <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase' }}>Load</Text>
            <Text style={{ color: t.accent, fontFamily: t.mono, fontSize: 40, fontWeight: '700' }}>
              {fmt(Math.round(planned / step) * step, step % 1 ? 1 : 0)} {settings.units}
            </Text>
            <Text style={{ color: t.textMuted }}>
              Exact {fmt(planned, 1)} {settings.units}, rounded to {step} {settings.units}. Rep constant k {fmt(k, 1)} for {exercise}.
            </Text>
            {rpe < 6 && <Text style={{ color: t.textMuted }}>A warmup easier than RPE 6 gives a rough number.</Text>}
          </>
        ) : (
          <Text style={{ color: filled ? t.danger : t.textMuted }}>
            {filled ? 'Reps must be whole numbers from 1 to 30, RPE felt 1 to 10, target RPE 5 to 10.' : 'Fill in all five fields.'}
          </Text>
        )}
      </Card>
    </ScrollView>
  )
}
