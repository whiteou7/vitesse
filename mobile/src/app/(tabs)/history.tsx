import { useFocusEffect, useRouter } from 'expo-router'
import { useCallback, useMemo, useState, type ReactNode } from 'react'
import { Pressable, RefreshControl, SectionList, Text, View } from 'react-native'
import { listSets, type SetSummary } from '../../lib/api'
import { estimateRMs, estimateRpe, fullReps, rpeFit, rpeRange } from '../../lib/metrics'
import { showLoad, useSettings, withLifts } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { useUploadState } from '../../lib/uploads'
import { Card, ErrorCard, fmt } from '../../components/ui'
import { LiftPicker } from '../../components/LiftPicker'

const day = (start: number) => new Date(start * 1000).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })

type Estimate = { rpe: ReturnType<typeof estimateRpe>; rm?: number }

const lbl = { color: t.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 } as const
const val = { color: t.text, fontFamily: t.mono, fontSize: 15 } as const
const small = { color: t.textMuted, fontSize: 11 } as const

const Col = ({ label, flex = 1, children }: { label: string; flex?: number; children: ReactNode }) => (
  <View style={{ flex, gap: 2 }}>
    <Text style={lbl}>{label}</Text>
    {children}
  </View>
)

function Row({ set, est }: { set: SetSummary; est?: Estimate }) {
  const router = useRouter()
  const settings = useSettings()
  const { state } = useUploadState(set.id)
  const reps = fullReps(set)
  const mark = state === 'none' ? (set.has_video ? 'video' : '') : state === 'failed' ? 'upload failed' : 'uploading video'
  const last = reps[reps.length - 1]
  const guess = est?.rpe ? (est.rpe.rpe <= 5 ? '≤5' : rpeRange(est.rpe.rpe)) : null // the ± band stays on the set screen
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(`/set/${set.id}`)} style={{ minHeight: 48 }}>
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <Text style={{ color: t.text, fontWeight: '600', fontSize: 16 }}>
            {set.exercise || 'Set'}
            <Text style={{ color: t.textMuted, fontWeight: '400' }}>
              {'  '}
              {set.load_kg != null ? `${+fmt(showLoad(settings, set.load_kg), 1)} ${settings.units} × ${reps.length}` : `${reps.length} reps`}
            </Text>
          </Text>
          {!!mark && <Text style={{ color: state === 'failed' ? t.danger : t.textMuted, fontSize: 12 }}>{mark}</Text>}
        </View>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Col label="Last rep avg">
            <Text style={val}>{last ? fmt(last.mean_velocity) : '-'}<Text style={small}> m/s</Text></Text>
          </Col>
          <Col label="RPE" flex={1.2}>
            {set.rpe != null ? (
              <>
                <Text style={[val, { color: t.accent }]}>{rpeRange(set.rpe)}</Text>
                {guess && <Text style={[small, { fontFamily: t.mono }]}>est {guess}</Text>}
              </>
            ) : (
              <Text style={[val, { color: t.textMuted }]}>{guess ?? '-'}{guess && <Text style={small}> est</Text>}</Text>
            )}
          </Col>
          <Col label="Est. 1RM">
            <Text style={val}>
              {est?.rm != null ? fmt(showLoad(settings, est.rm), 0) : '-'}
              {est?.rm != null && <Text style={small}> {settings.units}</Text>}
            </Text>
          </Col>
        </View>
      </Card>
    </Pressable>
  )
}

export default function History() {
  const settings = useSettings()
  const [sets, setSets] = useState<SetSummary[]>([])
  const [error, setError] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  const [filter, setFilter] = useState({ lift: '', variation: '' }) // lift '' shows every set

  const load = useCallback(async () => {
    setRefreshing(true)
    try {
      setSets(await listSets())
      setError('')
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    }
    setRefreshing(false)
  }, [])
  useFocusEffect(useCallback(() => void load(), [load]))

  const lifts = [...new Set(withLifts(settings, sets).map((s) => s.lift).filter(Boolean))] as string[] // old sets' lifts not in Settings too
  // Estimated RPE and 1RM per set; a set with a felt RPE stays out of its own RPE estimate.
  // Variations use their main lift's constants.
  const estimates = useMemo(() => {
    const out = new Map<string, Estimate>()
    const tagged = withLifts(settings, sets)
    for (const lift of new Set(tagged.map((s) => s.lift).filter(Boolean)) as Set<string>) {
      const fit = rpeFit(tagged, lift)
      const rms = new Map(estimateRMs(tagged, lift).map((e) => [e.set.id, e.rm]))
      for (const s of tagged) {
        if (s.lift !== lift) continue
        const trains = s.learn !== false && s.rpe != null && s.rpe >= 6
        const own = trains ? rpeFit(tagged.filter((o) => o.id !== s.id), lift) : fit // other sets don't train the fit
        out.set(s.id, { rpe: estimateRpe(fullReps(s), own), rm: rms.get(s.id) })
      }
    }
    return out
  }, [sets, settings.variations, settings.customExercises])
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
      {error ? <View style={{ padding: 16 }}><ErrorCard message={error} onRetry={load} /></View> : null}
      <View style={{ padding: 16 }}>
        <LiftPicker all lift={filter.lift} variation={filter.variation} extra={lifts} onChange={(lift, variation) => setFilter({ lift, variation })} />
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(s) => s.id}
        renderItem={({ item }) => <Row set={item} est={estimates.get(item.id)} />}
        renderSectionHeader={({ section }) => <Text style={{ color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', paddingTop: 12, paddingBottom: 6 }}>{section.title}</Text>}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} tintColor={t.accent} />}
        ListEmptyComponent={<Text style={{ color: t.textMuted, padding: 16 }}>No sets yet. Record one on the Record tab.</Text>}
      />
    </View>
  )
}
