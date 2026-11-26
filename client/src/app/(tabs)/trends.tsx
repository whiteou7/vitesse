import { useState } from 'react'
import { RefreshControl, ScrollView } from 'react-native'
import { mainLifts, useSettings, withLifts } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { RmTrendCard } from '../../components/trends/RmTrendCard'
import { RpeCurveCard } from '../../components/trends/RpeCurveCard'
import { ErrorCard, LiftPicker } from '../../components/ui'
import { useSets } from '../../hooks/useSets'

export default function Trends() {
  const settings = useSettings()
  const { sets: raw, error, refreshing, reload } = useSets()
  const [picked, setPicked] = useState('')
  const [variant, setVariant] = useState('') // the e1RM graph's lift or variation; '' is the main lift

  const sets = withLifts(settings, raw) // variations count toward their main lift
  const names = [...new Set([...mainLifts(settings), ...sets.map((s) => s.lift || '')])].filter(Boolean)
  const exercise = picked || names[0]
  // e1RM is per exercise: the main lift or one of its variations, all estimated with the main lift's constants.
  const shown = variant || exercise

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} />}
    >
      {error ? <ErrorCard message={error} onRetry={reload} /> : null}
      <LiftPicker lift={exercise} variation={variant} extra={names} onChange={(lift, v) => (setPicked(lift), setVariant(v))} />
      <RpeCurveCard sets={sets} exercise={exercise} />
      <RmTrendCard sets={sets} exercise={exercise} shown={shown} />
    </ScrollView>
  )
}
