import { useMemo, useState } from 'react'
import { RefreshControl, SectionList, Text, View } from 'react-native'
import type { SetSummary } from '../../services/api'
import { historyEstimates } from '../../lib/estimates'
import { useSettings, withLifts } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { SetRow } from '../../components/history/SetRow'
import { ErrorCard, LiftPicker } from '../../components/ui'
import { useSets } from '../../hooks/useSets'

const day = (start: number) => new Date(start * 1000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

export default function History() {
  const settings = useSettings()
  const { sets, error, refreshing, reload } = useSets()
  const [filter, setFilter] = useState({ lift: '', variation: '' }) // lift '' shows every set

  const lifts = [...new Set(withLifts(settings, sets).map((s) => s.lift).filter(Boolean))] as string[] // old sets' lifts not in Settings too
  const estimates = useMemo(() => historyEstimates(settings, sets), [sets, settings.variations, settings.customExercises]) // eslint-disable-line react-hooks/exhaustive-deps
  const sections = useMemo(() => {
    const byDay = new Map<string, SetSummary[]>()
    for (const s of sets) {
      if (filter.lift && s.exercise !== (filter.variation || filter.lift)) continue
      const k = day(s.start)
      byDay.set(k, [...(byDay.get(k) ?? []), s])
    }
    return [...byDay].map(([title, data]) => ({ title, data })) // server order is newest first
  }, [sets, filter])

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      {error ? <View style={{ padding: 16 }}><ErrorCard message={error} onRetry={reload} /></View> : null}
      <View style={{ padding: 16 }}>
        <LiftPicker all lift={filter.lift} variation={filter.variation} extra={lifts} onChange={(lift, variation) => setFilter({ lift, variation })} />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => <SetRow set={item} est={estimates.get(item.id)} />}
        renderSectionHeader={({ section }) => <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', paddingTop: 12, paddingBottom: 6 }}>{section.title}</Text>}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={reload} tintColor={t.accent} />}
        ListEmptyComponent={<Text style={{ color: t.textMuted, padding: 16 }}>No sets yet</Text>}
      />
    </View>
  )
}
