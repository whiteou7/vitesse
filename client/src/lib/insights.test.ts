import test from 'node:test'
import assert from 'node:assert/strict'
import { insightSummary, localDayKey, todayInsights } from './insights.ts'
import type { Rep, RmSet } from './metrics.ts'

const rep = (v: number, partial = false): Rep => ({ start: 0, end: 1, mean_velocity: v, peak_velocity: v, rom: 0.5, partial })

// Noon local time on a fixed anchor day so localDayKey never crosses midnight regardless of runner timezone.
const BASE_DAY = new Date(2026, 10, 20, 12, 0, 0).getTime() / 1000
const dayAt = (offsetDays: number, offsetMin = 0) => BASE_DAY + offsetDays * 86400 + offsetMin * 60
const fmtKg = (kg: number) => `${+kg.toFixed(1)} kg`

const mkSet = (
  dayOffset: number,
  exercise: string,
  load_kg: number | null,
  velocities: number[],
  extra: Partial<RmSet> = {},
  offsetMin = 0,
): RmSet => ({
  exercise,
  start: dayAt(dayOffset, offsetMin),
  load_kg,
  reps: velocities.map((v) => rep(v)),
  ...extra,
})

test('localDayKey formats local YYYY-MM-DD and separates days', () => {
  assert.equal(localDayKey(dayAt(0)), '2026-11-20')
  assert.equal(localDayKey(dayAt(1)), '2026-11-21')
  assert.ok(localDayKey(dayAt(0)) < localDayKey(dayAt(1)))
})

test('returns empty when no valid sets were logged today', () => {
  const yesterday = [mkSet(-1, 'Squat', 180, [0.55, 0.5, 0.45], { rpe: 8 })]
  assert.deepEqual(todayInsights(yesterday, dayAt(0)), [])

  const zeroRepAndUnlabeled = [
    mkSet(0, 'Squat', 180, []),
    mkSet(0, '', 180, [0.5]),
    mkSet(0, 'Squat', 180, [0.5], { excluded: [0] }),
  ]
  assert.deepEqual(todayInsights(zeroRepAndUnlabeled, dayAt(0)), [])
})

test('detects low readiness and advises reducing load', () => {
  const sets: RmSet[] = [
    // 2 baseline days: 180 kg x5 @ RPE 8, top 0.53 m/s
    mkSet(-10, 'Squat', 180, [0.53, 0.50, 0.48, 0.45, 0.41], { rpe: 8 }),
    mkSet(-5, 'Squat', 180, [0.54, 0.51, 0.48, 0.46, 0.42], { rpe: 8 }),
    // Today: 170 kg x5 felt RPE 9 and moved much slower (top 0.46 m/s) -> clear readiness drop (>7%)
    mkSet(0, 'Squat', 170, [0.46, 0.43, 0.40, 0.37, 0.34], { rpe: 9 }),
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.exercise, 'Squat')
  assert.equal(insight.readiness, 'low')
  assert.equal(insight.tone, 'reduce')
  assert.equal(insight.badge, 'Reduce load')
  assert.ok(insight.rmPct != null && insight.rmPct <= -7, `rmPct=${insight.rmPct}`)
  assert.ok(insight.velDelta != null && insight.velDelta < -0.05, `velDelta=${insight.velDelta}`)
  assert.match(insightSummary(insight, fmtKg), /reducing load ~5–10%/i)
})

test('mild low readiness (-4% to -7%) suggests ~5% reduction', () => {
  const sets: RmSet[] = [
    mkSet(-7, 'Squat', 180, [0.53, 0.50, 0.48, 0.45, 0.41], { rpe: 8 }),
    mkSet(-3, 'Squat', 180, [0.53, 0.50, 0.48, 0.45, 0.41], { rpe: 8 }),
    // ~5% lower load at same reps, RPE and speed
    mkSet(0, 'Squat', 171, [0.51, 0.48, 0.45, 0.42, 0.39], { rpe: 8 }),
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.readiness, 'low')
  assert.equal(insight.tone, 'reduce')
  assert.ok(insight.rmPct != null && insight.rmPct <= -4 && insight.rmPct > -7, `rmPct=${insight.rmPct}`)
  assert.match(insightSummary(insight, fmtKg), /reducing load ~5% today/i)
})

test('normal day-to-day variation stays On track without false alarms', () => {
  const sets: RmSet[] = [
    mkSet(-7, 'Bench', 100, [0.35, 0.32, 0.29], { rpe: 7 }),
    mkSet(-3, 'Bench', 100, [0.34, 0.31, 0.28], { rpe: 7 }),
    mkSet(0, 'Bench', 100, [0.33, 0.30, 0.27], { rpe: 7 }),
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.readiness, 'normal')
  assert.equal(insight.tone, 'steady')
  assert.equal(insight.badge, 'On track')
  assert.match(insightSummary(insight, fmtKg), /Stay on plan/i)
})

test('high readiness with low fatigue shows Moving fast', () => {
  const sets: RmSet[] = [
    mkSet(-7, 'Deadlift', 220, [0.30], { rpe: 7.5 }),
    mkSet(-3, 'Deadlift', 220, [0.31], { rpe: 7.5 }),
    // Heavier + faster today
    mkSet(0, 'Deadlift', 235, [0.34], { rpe: 7 }),
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.readiness, 'high')
  assert.equal(insight.tone, 'push')
  assert.equal(insight.badge, 'Moving fast')
  assert.ok(insight.rmPct != null && insight.rmPct >= 4)
  assert.match(insightSummary(insight, fmtKg), /push slightly/i)
})

test('velocity-only drop on sets without RPE triggers Reduce load', () => {
  const sets: RmSet[] = [
    mkSet(-7, 'Deadlift', 200, [0.40, 0.39, 0.38, 0.37], { rpe: 6 }),
    mkSet(-3, 'Deadlift', 200, [0.41, 0.39, 0.38, 0.36], { rpe: 6 }),
    // Today: no RPE logged, same 200 kg moved 0.08 m/s slower -> velPct ~ -6.5%
    mkSet(0, 'Deadlift', 200, [0.32, 0.31, 0.30, 0.29]),
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.readiness, 'low')
  assert.equal(insight.tone, 'reduce')
  assert.ok(insight.velDelta != null && insight.velDelta < -0.06)
})

test('variation compares against itself, not its main lift', () => {
  const sets: RmSet[] = [
    // Main Bench is much heavier (140 kg) than Spoto Bench (115 kg)
    mkSet(-8, 'Bench', 140, [0.32, 0.28, 0.24], { lift: 'Bench', rpe: 8 }),
    mkSet(-5, 'Spoto Bench', 115, [0.26, 0.23, 0.19], { lift: 'Bench', rpe: 8.5 }),
    // Today's Spoto Bench matches prior Spoto Bench -> should be On track, NOT falsely low vs 140 kg Bench!
    mkSet(0, 'Spoto Bench', 115, [0.26, 0.23, 0.19], { lift: 'Bench', rpe: 8.5 }),
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.exercise, 'Spoto Bench')
  assert.equal(insight.lift, 'Bench')
  assert.equal(insight.priorDays, 1)
  assert.equal(insight.readiness, 'normal')
  assert.equal(insight.tone, 'steady')
  assert.ok(insight.velDelta != null && Math.abs(insight.velDelta) < 0.01)
})

test('detects within-session set-to-set velocity drop at the same load', () => {
  const base: RmSet[] = [
    mkSet(-5, 'Close Grip', 100, [0.32, 0.29, 0.26, 0.23], { lift: 'Bench', rpe: 8 }),
  ]

  // Moderate drop (12.5%): 0.32 -> 0.28
  const mod = todayInsights([
    ...base,
    mkSet(0, 'Close Grip', 100, [0.32, 0.29, 0.27, 0.24], { lift: 'Bench' }, 0),
    mkSet(0, 'Close Grip', 100, [0.28, 0.26, 0.24, 0.22], { lift: 'Bench' }, 5),
  ], dayAt(0, 10))[0]
  assert.equal(mod.tone, 'caution')
  assert.equal(mod.badge, 'Fatigue building')
  assert.ok(mod.setDrop && Math.abs(mod.setDrop.dropPct - 12.5) < 0.5)

  // High drop (21.9%): 0.32 -> 0.25
  const high = todayInsights([
    ...base,
    mkSet(0, 'Close Grip', 100, [0.32, 0.29, 0.27, 0.24], { lift: 'Bench' }, 0),
    mkSet(0, 'Close Grip', 100, [0.25, 0.23, 0.21, 0.19], { lift: 'Bench' }, 5),
  ], dayAt(0, 10))[0]
  assert.equal(high.tone, 'reduce')
  assert.equal(high.badge, 'High fatigue')
  assert.ok(high.setDrop && high.setDrop.dropPct >= 20)
  assert.match(insightSummary(high, fmtKg), /100 kg.*dropping load or wrapping up/i)
})

test('pyramid loads do not falsely trigger same-load setDrop', () => {
  const sets: RmSet[] = [
    mkSet(-5, 'Squat', 180, [0.53, 0.50, 0.48, 0.45, 0.41], { rpe: 8 }),
    mkSet(0, 'Squat', 170, [0.57, 0.55, 0.54, 0.52, 0.50], {}, 0),
    mkSet(0, 'Squat', 180, [0.53, 0.51, 0.49, 0.47, 0.45], {}, 5),
    mkSet(0, 'Squat', 190, [0.49, 0.47, 0.45, 0.42, 0.39], {}, 10),
  ]
  const [insight] = todayInsights(sets, dayAt(0, 15))
  assert.equal(insight.setDrop, null)
  assert.equal(insight.tone, 'steady')
})

test('detects high intra-set velocity loss (>=35%) and ignores singles', () => {
  const sets: RmSet[] = [
    mkSet(-5, 'Bench', 110, [0.28, 0.24, 0.20], { rpe: 8.5 }),
    mkSet(0, 'Bench', 100, [0.34], {}, 0), // single -> 0% rep loss
    // Heavier load at RPE 9.5 keeps e1RM matched while causing a 39.3% intra-set speed drop.
    mkSet(0, 'Bench', 115, [0.28, 0.22, 0.17], { rpe: 9.5 }, 5),
  ]
  const [insight] = todayInsights(sets, dayAt(0, 10))
  assert.equal(insight.tone, 'caution')
  assert.equal(insight.badge, 'High rep fatigue')
  assert.ok(insight.maxRepLossPct > 39)
  assert.match(insightSummary(insight, fmtKg), /39% speed drop within a set/i)
})

test('custom exercises without a velocity curve still evaluate e1RM and fatigue', () => {
  const sets: RmSet[] = [
    mkSet(-5, 'Row', 80, [0.60, 0.56, 0.52, 0.48, 0.44], { rpe: 8 }),
    mkSet(0, 'Row', 72.5, [0.55, 0.51, 0.47, 0.43, 0.39], { rpe: 8.5 }),
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.velDelta, null)
  assert.equal(insight.velPct, null)
  assert.equal(insight.readiness, 'low')
  assert.equal(insight.tone, 'reduce')
})

test('first session reports no_baseline and orders multiple exercises newest first', () => {
  const sets: RmSet[] = [
    mkSet(0, 'Squat', 160, [0.58, 0.56, 0.54], {}, 0),
    mkSet(0, 'Bench', 100, [0.36, 0.34, 0.32], {}, 20),
  ]
  const out = todayInsights(sets, dayAt(0, 30))
  assert.equal(out.length, 2)
  assert.equal(out[0].exercise, 'Bench') // more recent first
  assert.equal(out[1].exercise, 'Squat')
  assert.equal(out[0].readiness, 'no_baseline')
  assert.equal(out[0].badge, 'First session')
})

test('light warmup sets below 55% 1RM with no RPE show Warming up', () => {
  const sets: RmSet[] = [
    mkSet(-5, 'Squat', 180, [0.53, 0.50, 0.48, 0.45, 0.41], { rpe: 8 }), // ~220 kg e1RM
    mkSet(0, 'Squat', 100, [0.85, 0.84, 0.83]), // ~45% 1RM, no RPE
  ]
  const [insight] = todayInsights(sets, dayAt(0))
  assert.equal(insight.readiness, 'no_data')
  assert.equal(insight.badge, 'Warming up')
  assert.equal(insight.tone, 'steady')
})
