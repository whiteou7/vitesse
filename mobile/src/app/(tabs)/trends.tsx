import { useCallback, useState } from 'react'
import { RefreshControl, ScrollView, Text, View } from 'react-native'
import { useFocusEffect } from 'expo-router'
import { listSets, type SetSummary } from '../../lib/api'
import { estimateRMs, liftOf, median, RPE_CURVES, rpeFit, rpePoints, rpeSpeed } from '../../lib/metrics'
import { mainLifts, showLoad, useSettings, withLifts } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { CurveChart, LineChart } from '../../components/charts'
import { Card, ErrorCard, fmt } from '../../components/ui'
import { LiftPicker } from '../../components/LiftPicker'

const day = (start: number) => new Date(start * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

export default function Trends() {
  const settings = useSettings()
  const [raw, setSets] = useState<SetSummary[]>([])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [picked, setPicked] = useState('')
  const [variant, setVariant] = useState('') // the e1RM graph's lift or variation; '' is the main lift

  const load = useCallback(() => {
    setBusy(true)
    listSets()
      .then((v) => { setSets(v); setError('') })
      .catch((e) => setError(e.message))
      .finally(() => setBusy(false))
  }, [])
  useFocusEffect(load)

  const sets = withLifts(settings, raw) // variations count toward their main lift
  const names = [...new Set([...mainLifts(settings), ...sets.map((s) => s.lift || '')])].filter(Boolean)
  const exercise = picked || names[0]

  // Rep speed against RPE: the lift's starting curve, the lifter's curve, and the reps it learned from.
  const pts = rpePoints(sets, exercise).map((p) => ({ x: 10 - p.rir, y: p.v }))
  const own = rpeFit(sets, exercise)
  const start = RPE_CURVES[exercise] ?? (own && RPE_CURVES.Squat)
  const rated = sets.filter((s) => liftOf(s) === exercise && s.learn !== false && s.rpe != null && s.rpe >= 6).length
  const lo = Math.min(5, ...pts.map((p) => p.x))
  const curve = (c: { v0: number; a: number }) =>
    Array.from({ length: 41 }, (_, i) => lo + ((10 - lo) * i) / 40).map((x) => ({ x, y: rpeSpeed(c, 10 - x) }))

  // e1RM is per exercise: the main lift or one of its variations, all estimated with the main lift's constants.
  const shown = variant || exercise

  // Median per-set 1RM estimate per day; the whole history trains the fit.
  const rmByDay = new Map<string, { x: number; rms: number[] }>()
  for (const { set: s, rm: v } of estimateRMs(sets, exercise)) {
    if (s.exercise !== shown) continue
    const key = day(s.start)
    const d = rmByDay.get(key) ?? { x: s.start, rms: [] }
    d.x = Math.min(d.x, s.start)
    d.rms.push(v)
    rmByDay.set(key, d)
  }
  const rmDays = [...rmByDay].map(([label, d]) => ({ x: d.x, y: showLoad(settings, median(d.rms)), label })).sort((a, b) => a.x - b.x)
  const prev = rmDays.slice(-6, -1).map((p) => p.y)
  const latest = rmDays[rmDays.length - 1]
  const pct = prev.length ? (latest.y / median(prev) - 1) * 100 : 0

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, gap: 16 }}
      refreshControl={<RefreshControl refreshing={busy} onRefresh={load} tintColor={t.accent} />}
    >
      {error ? <ErrorCard message={error} onRetry={load} /> : null}
      <LiftPicker lift={exercise} variation={variant} extra={names} onChange={(lift, v) => (setPicked(lift), setVariant(v))} />
      <Card style={{ gap: 8 }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>Bar speed vs effort (RPE)</Text>
        {start ? (
          <>
            <CurveChart
              x={[lo, 10]}
              points={pts}
              curves={[
                { points: curve(start), color: t.textMuted, dashed: true },
                ...(own && pts.length ? [{ points: curve(own), color: t.accent }] : []),
              ]}
            />
            <Text style={{ color: t.textMuted }}>
              {pts.length
                ? `Dashed line: typical lifter. Solid line: you, based on ${pts.length} reps from ${rated} ${rated === 1 ? 'set' : 'sets'} where you entered an RPE of 6 or more.`
                : 'Dashed line: typical lifter. Enter how hard a set felt (RPE) on its page to start your own line.'}
            </Text>
          </>
        ) : (
          <Text style={{ color: t.textMuted }}>Enter how hard a {exercise} set felt (RPE) on its page to see this graph.</Text>
        )}
      </Card>
      <Card style={{ gap: 8 }}>
        <Text style={{ color: t.text, fontSize: 16, fontWeight: '600' }}>Estimated max (1RM), {shown} ({settings.units})</Text>
        {rmDays.length ? (
          <>
            <LineChart points={rmDays} labels={[rmDays[0].label, latest.label]} />
            <View>
              <Text style={{ color: t.textMuted, fontSize: 12, textTransform: 'uppercase' }}>Latest</Text>
              <Text style={{ color: t.accent, fontFamily: t.mono, fontSize: 22, fontWeight: '600' }}>
                {fmt(latest.y, 1)} {settings.units}
              </Text>
              {prev.length ? (
                <Text style={{ color: t.textMuted }}>
                  {`${pct > 0 ? '+' : ''}${fmt(pct, 1)}% compared with your last ${prev.length} training ${prev.length === 1 ? 'day' : 'days'}`}
                </Text>
              ) : null}
            </View>
          </>
        ) : (
          <Text style={{ color: t.textMuted }}>Record {shown} sets with the weight entered to see this graph.</Text>
        )}
      </Card>
    </ScrollView>
  )
}
