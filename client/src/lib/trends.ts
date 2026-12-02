import { estimateRMs, median, RPE_CURVES, rpeFit, rpePoints, rpeSpeed, type RmSet, type RpeSet } from './metrics.ts'

const day = (start: number) => new Date(start * 1000).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })

// Rep speed against RPE: the lift's starting curve, the lifter's curve, and the reps it learned from.
export function rpeCurves(sets: RpeSet[], exercise: string) {
  const pts = rpePoints(sets, exercise).map((p) => ({ x: 10 - p.rir, y: p.v }))
  const own = rpeFit(sets, exercise)
  const start = RPE_CURVES[exercise] ?? (own && RPE_CURVES.Squat)
  const lo = Math.min(5, ...pts.map((p) => p.x))
  const curve = (c: { v0: number; a: number }) =>
    Array.from({ length: 41 }, (_, i) => lo + ((10 - lo) * i) / 40).map((x) => ({ x, y: rpeSpeed(c, 10 - x) }))
  return { pts, own, start, lo, curve }
}

// The day's 1RM: mean of its 3 highest set estimates, so fatigued and backoff sets don't pull it down.
export const dayRM = (rms: number[]) => {
  const top = [...rms].sort((a, b) => b - a).slice(0, 3)
  return top.reduce((t, x) => t + x, 0) / top.length
}

// 1RM per day for `shown` (the lift or one of its variations), with the change against the previous training
// days. The whole history of the main lift trains the fit. show converts kg to the display unit.
export function rmTrend<T extends RmSet>(sets: T[], exercise: string, shown: string, show: (kg: number) => number) {
  const rmByDay = new Map<string, { x: number; rms: number[] }>()
  for (const { set: s, rm: v } of estimateRMs(sets, exercise)) {
    if (s.exercise !== shown) continue
    const key = new Date(s.start * 1000).toDateString() // includes the year, unlike the label
    const d = rmByDay.get(key) ?? { x: s.start, rms: [] }
    d.x = Math.min(d.x, s.start)
    d.rms.push(v)
    rmByDay.set(key, d)
  }
  const rmDays = [...rmByDay.values()].map((d) => ({ x: d.x, y: show(dayRM(d.rms)), label: day(d.x) })).sort((a, b) => a.x - b.x)
  const prev = rmDays.slice(-6, -1).map((p) => p.y)
  const latest = rmDays[rmDays.length - 1]
  const pct = prev.length ? (latest.y / median(prev) - 1) * 100 : 0
  return { rmDays, prev, latest, pct }
}
