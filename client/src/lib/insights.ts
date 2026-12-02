import { best, estimateRMs, fullReps, liftOf, lossPct, median, rmFit, type RmSet } from './metrics.ts'
import { dayRM } from './trends.ts'

export const BASELINE_DAYS = 5
export const READINESS_LOW_PCT = -4
export const READINESS_VERY_LOW_PCT = -7
export const READINESS_LOW_VEL_PCT = -5
export const READINESS_HIGH_PCT = 4
export const SET_DROP_MODERATE_PCT = 10
export const SET_DROP_HIGH_PCT = 15
export const REP_LOSS_HIGH_PCT = 35

const VEL_SHARE_MIN = 0.55
const VEL_SHARE_MAX = 1.05

export type InsightTone = 'reduce' | 'caution' | 'push' | 'steady'
export type ReadinessState = 'low' | 'normal' | 'high' | 'no_baseline' | 'no_data'

export type SetDrop = {
  loadKg: number
  peakV: number
  latestV: number
  dropPct: number
  setsAtLoad: number
}

export type ExerciseInsight = {
  exercise: string
  lift: string
  lastStart: number // unix seconds of most recent valid set today
  setCount: number // today's sets with >= 1 full rep
  priorDays: number // 0..BASELINE_DAYS prior training days in baseline
  rmPct: number | null // today's e1RM (top-3 average) vs prior baseline, %
  velDelta: number | null // median (fastest rep - expected velocity at load), m/s
  velPct: number | null // velDelta * slope * 100, approximate %1RM equivalent
  readiness: ReadinessState
  setDrop: SetDrop | null
  maxRepLossPct: number
  latestRepLossPct: number
  tone: InsightTone
  badge: string
}

// Local calendar date YYYY-MM-DD so days sort chronologically and match the History day sections.
export function localDayKey(unixSec: number) {
  const d = new Date(unixSec * 1000)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

// Per-exercise readiness and within-session fatigue insights for today's sets, newest activity first.
// `sets` should be the lifter's full history tagged with main lift via `withLifts`.
export function todayInsights(sets: RmSet[], nowSec = Date.now() / 1000): ExerciseInsight[] {
  const todayKey = localDayKey(nowSec)
  const upToToday = sets.filter((s) => localDayKey(s.start) <= todayKey)
  const priorAll = upToToday.filter((s) => localDayKey(s.start) < todayKey)

  // Group today's valid sets (named exercise with at least one full rep) by exercise.
  const todayByEx = new Map<string, RmSet[]>()
  for (const s of upToToday) {
    if (localDayKey(s.start) !== todayKey || !s.exercise || !fullReps(s).length) continue
    const list = todayByEx.get(s.exercise) ?? []
    list.push(s)
    todayByEx.set(s.exercise, list)
  }
  if (!todayByEx.size) return []

  // Cache per-main-lift fits and e1RM lists so multiple variations of one lift don't recompute them.
  const rmCache = new Map<string, ReturnType<typeof estimateRMs<RmSet>>>()
  const fitCache = new Map<string, ReturnType<typeof rmFit>>()
  const rmsFor = (lift: string) => {
    let v = rmCache.get(lift)
    if (!v) rmCache.set(lift, (v = estimateRMs(upToToday, lift)))
    return v
  }
  const fitFor = (lift: string) => {
    let v = fitCache.get(lift)
    if (!v) fitCache.set(lift, (v = rmFit(priorAll, lift)))
    return v
  }

  const out: ExerciseInsight[] = []
  for (const [exercise, rawToday] of todayByEx) {
    const todaySets = [...rawToday].sort((a, b) => a.start - b.start)
    const lift = liftOf(todaySets[0]) ?? exercise
    const lastStart = todaySets[todaySets.length - 1].start

    // Day-by-day e1RM for this exact exercise (variations compare against themselves, using main lift constants).
    const rmByDay = new Map<string, number[]>()
    for (const { set: s, rm } of rmsFor(lift)) {
      if (s.exercise !== exercise) continue
      const k = localDayKey(s.start)
      const list = rmByDay.get(k) ?? []
      list.push(rm)
      rmByDay.set(k, list)
    }

    const priorEntries = [...rmByDay.entries()]
      .filter(([k]) => k < todayKey)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(-BASELINE_DAYS)
    const priorDays = priorEntries.length
    const priorKeys = new Set(priorEntries.map(([k]) => k))
    const baseRm = priorDays ? median(priorEntries.map(([, rms]) => dayRM(rms))) : null
    const todayRms = rmByDay.get(todayKey) ?? []
    const todayRm = todayRms.length ? dayRM(todayRms) : null
    const rmPct = todayRm != null && baseRm != null && baseRm > 0 ? (todayRm / baseRm - 1) * 100 : null

    // Exercise-calibrated velocity baseline: cancels variation speed offsets while adjusting for load via lift slope.
    let velDelta: number | null = null
    let velPct: number | null = null
    const { slope } = fitFor(lift)
    if (baseRm != null && baseRm > 0 && slope != null && priorDays > 0) {
      const vmaxSamples: number[] = []
      for (const s of priorAll) {
        if (s.exercise !== exercise || !priorKeys.has(localDayKey(s.start)) || s.load_kg == null) continue
        const reps = fullReps(s)
        if (!reps.length) continue
        const share = s.load_kg / baseRm
        if (share < VEL_SHARE_MIN || share > VEL_SHARE_MAX) continue
        vmaxSamples.push(best(reps) - (1 - share) / slope)
      }
      if (vmaxSamples.length) {
        const exVmax = median(vmaxSamples)
        const deltas: number[] = []
        for (const s of todaySets) {
          if (s.load_kg == null) continue
          const share = s.load_kg / baseRm
          if (share < VEL_SHARE_MIN || share > VEL_SHARE_MAX) continue
          const expectedV = exVmax + (1 - share) / slope
          deltas.push(best(fullReps(s)) - expectedV)
        }
        if (deltas.length) {
          velDelta = median(deltas)
          velPct = velDelta * slope * 100
        }
      }
    }

    // Readiness classification.
    const score = rmPct ?? velPct
    let readiness: ReadinessState
    if (priorDays === 0) readiness = 'no_baseline'
    else if (score == null) readiness = 'no_data'
    else if (score <= READINESS_LOW_PCT || (velPct != null && velPct <= READINESS_LOW_VEL_PCT)) readiness = 'low'
    else if (score >= READINESS_HIGH_PCT) readiness = 'high'
    else readiness = 'normal'

    // Within-session set-to-set velocity drop across repeated sets at the exact same load.
    const byLoad = new Map<number, { tops: number[]; lastAt: number }>()
    for (const s of todaySets) {
      if (s.load_kg == null) continue
      const top = best(fullReps(s))
      const entry = byLoad.get(s.load_kg) ?? { tops: [], lastAt: s.start }
      entry.tops.push(top)
      entry.lastAt = s.start
      byLoad.set(s.load_kg, entry)
    }
    let setDrop: SetDrop | null = null
    let setDropLastAt = -1
    for (const [loadKg, { tops, lastAt }] of byLoad) {
      if (tops.length < 2) continue
      const peakV = Math.max(...tops.slice(0, -1))
      const latestV = tops[tops.length - 1]
      const dropPct = peakV > 0 ? Math.max(0, ((peakV - latestV) / peakV) * 100) : 0
      if (!setDrop || dropPct > setDrop.dropPct || (dropPct === setDrop.dropPct && lastAt > setDropLastAt)) {
        setDrop = { loadKg, peakV, latestV, dropPct, setsAtLoad: tops.length }
        setDropLastAt = lastAt
      }
    }

    // Intra-set velocity loss across multi-rep sets today.
    const repLosses: number[] = []
    for (const s of todaySets) {
      const reps = fullReps(s)
      if (reps.length >= 2) repLosses.push(lossPct(reps))
    }
    const maxRepLossPct = repLosses.length ? Math.max(...repLosses) : 0
    const latestRepLossPct = repLosses.length ? repLosses[repLosses.length - 1] : 0

    // Overall tone and status badge.
    const highSetDrop = setDrop != null && setDrop.dropPct >= SET_DROP_HIGH_PCT
    const modSetDrop = setDrop != null && setDrop.dropPct >= SET_DROP_MODERATE_PCT
    const highRepLoss = maxRepLossPct >= REP_LOSS_HIGH_PCT

    let tone: InsightTone
    let badge: string
    if (readiness === 'low') {
      tone = 'reduce'
      badge = 'Reduce load'
    } else if (highSetDrop) {
      tone = 'reduce'
      badge = 'High fatigue'
    } else if (modSetDrop) {
      tone = 'caution'
      badge = 'Fatigue building'
    } else if (highRepLoss) {
      tone = 'caution'
      badge = 'High rep fatigue'
    } else if (readiness === 'high') {
      tone = 'push'
      badge = 'Moving fast'
    } else if (readiness === 'no_baseline') {
      tone = 'steady'
      badge = 'First session'
    } else if (readiness === 'no_data') {
      tone = 'steady'
      badge = 'Warming up'
    } else {
      tone = 'steady'
      badge = 'On track'
    }

    out.push({
      exercise,
      lift,
      lastStart,
      setCount: todaySets.length,
      priorDays,
      rmPct,
      velDelta,
      velPct,
      readiness,
      setDrop,
      maxRepLossPct,
      latestRepLossPct,
      tone,
      badge,
    })
  }

  return out.sort((a, b) => b.lastStart - a.lastStart)
}

const signed = (n: number, digits: number) => `${n > 0 ? '+' : ''}${n.toFixed(digits)}`
const sessionsText = (n: number) => `your last ${n} ${n === 1 ? 'session' : 'sessions'}`

// Plain-English coaching line for one exercise insight. `formatLoad` turns kg into display units (e.g. "185 kg").
export function insightSummary(i: ExerciseInsight, formatLoad: (kg: number) => string): string {
  const highSetDrop = i.setDrop != null && i.setDrop.dropPct >= SET_DROP_HIGH_PCT
  const modSetDrop = i.setDrop != null && i.setDrop.dropPct >= SET_DROP_MODERATE_PCT
  const highRepLoss = i.maxRepLossPct >= REP_LOSS_HIGH_PCT

  if (i.readiness === 'low') {
    const worst = Math.min(i.rmPct ?? 0, i.velPct ?? 0)
    const cut = worst <= READINESS_VERY_LOW_PCT ? '5–10%' : '5%'
    let reason: string
    if (i.rmPct != null && i.velDelta != null) {
      reason = `e1RM is ${Math.abs(i.rmPct).toFixed(1)}% below ${sessionsText(i.priorDays)} (${signed(i.velDelta, 2)} m/s)`
    } else if (i.rmPct != null) {
      reason = `e1RM is ${Math.abs(i.rmPct).toFixed(1)}% below ${sessionsText(i.priorDays)}`
    } else {
      reason = `Bar speed is ${signed(i.velDelta ?? 0, 2)} m/s vs ${sessionsText(i.priorDays)}`
    }
    const fatigueNote = modSetDrop && i.setDrop
      ? `, and top speed dropped ${Math.round(i.setDrop.dropPct)}% across sets at ${formatLoad(i.setDrop.loadKg)}`
      : ''
    return `${reason}${fatigueNote}. Consider reducing load ~${cut} today.`
  }

  if (highSetDrop && i.setDrop) {
    const lead = i.readiness === 'high'
      ? 'Started fast, but top speed dropped'
      : i.readiness === 'normal'
        ? 'Readiness started on track, but top speed dropped'
        : 'Top speed dropped'
    const repNote = highRepLoss ? ` (${Math.round(i.maxRepLossPct)}% rep drop)` : ''
    return `${lead} ${Math.round(i.setDrop.dropPct)}% across sets at ${formatLoad(i.setDrop.loadKg)}${repNote}. Consider dropping load or wrapping up.`
  }

  if (modSetDrop && i.setDrop) {
    const lead = (i.readiness === 'normal' || i.readiness === 'high') && i.rmPct != null
      ? `Readiness is ${i.readiness === 'high' ? 'strong' : 'on track'} (${signed(i.rmPct, 1)}% e1RM), but top speed dropped`
      : 'Top speed dropped'
    const repNote = highRepLoss ? ` (${Math.round(i.maxRepLossPct)}% rep drop)` : ''
    return `${lead} ${Math.round(i.setDrop.dropPct)}% across sets at ${formatLoad(i.setDrop.loadKg)}${repNote} — consider resting longer or lightening remaining sets.`
  }

  if (highRepLoss) {
    const lead = (i.readiness === 'normal' || i.readiness === 'high') && i.rmPct != null
      ? `Readiness is ${i.readiness === 'high' ? 'strong' : 'on track'} (${signed(i.rmPct, 1)}% e1RM), with a ${Math.round(i.maxRepLossPct)}% speed drop within a set`
      : `High speed drop within a set (${Math.round(i.maxRepLossPct)}%)`
    return `${lead} — allow extra rest or lighten remaining sets.`
  }

  if (i.readiness === 'high') {
    const detail = i.rmPct != null
      ? `e1RM is ${signed(i.rmPct, 1)}% vs ${sessionsText(i.priorDays)}${i.velDelta != null ? ` (${signed(i.velDelta, 2)} m/s)` : ''}`
      : `Bar speed is ${signed(i.velDelta ?? 0, 2)} m/s vs ${sessionsText(i.priorDays)}`
    return `${detail}. Good day to hold planned loads or push slightly.`
  }

  if (i.readiness === 'no_baseline') {
    return `First logged session for ${i.exercise} — future sessions will compare readiness against today.`
  }

  if (i.readiness === 'no_data') {
    return `Log a working set with weight to compare today's readiness with ${sessionsText(i.priorDays)}.`
  }

  const metric = i.rmPct != null
    ? ` (${signed(i.rmPct, 1)}% e1RM${i.velDelta != null ? `, ${signed(i.velDelta, 2)} m/s` : ''})`
    : i.velDelta != null
      ? ` (${signed(i.velDelta, 2)} m/s)`
      : ''
  return `In line with ${sessionsText(i.priorDays)}${metric}. Stay on plan.`
}
