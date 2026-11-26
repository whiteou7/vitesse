import { useFocusEffect } from 'expo-router'
import { useCallback, useState } from 'react'
import { ScrollView } from 'react-native'
import { listSets, type SetSummary } from '../../services/api'
import { EMPTY_INPUTS, planFromInputs } from '../../lib/loadPlan'
import { rmFit } from '../../lib/metrics'
import { mainLifts, useSettings, withLifts } from '../../lib/settings'
import { LoadForm } from '../../components/load/LoadForm'
import { LoadResult } from '../../components/load/LoadResult'
import { Chip } from '../../components/ui'

// Plans the main set's load from the last warmup, which usually isn't recorded.
export default function Load() {
  const settings = useSettings()
  const [exercise, setExercise] = useState('Squat')
  const [inputs, setInputs] = useState(EMPTY_INPUTS)
  const [hist, setHist] = useState<SetSummary[]>([])
  useFocusEffect(useCallback(() => {
    listSets().then(setHist).catch(() => {}) // without history each lift's starting k is used
  }, []))

  const k = rmFit(withLifts(settings, hist), exercise).k
  const plan = planFromInputs(inputs, k)

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {mainLifts(settings).map((n) => <Chip key={n} label={n} selected={n === exercise} onPress={() => setExercise(n)} />)}
      </ScrollView>
      <LoadForm value={inputs} onChange={setInputs} />
      <LoadResult {...plan} />
    </ScrollView>
  )
}
