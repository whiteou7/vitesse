import test from 'node:test'
import assert from 'node:assert/strict'
import { best, estimateRMs, estimateRpe, fullReps, kgToLb, lossPct, median, meanOf, regress, repsRM, rmFit, RM_CURVES, RPE_CURVES, placeVideo, planLoad, rpeFit, rpePoints, rpeRange, rpeSpeed, rpeText, setRir, setRM, velRM, velocityAt, velocityTrace, type Rep } from './metrics.ts'

const rep = (v: number, partial = false): Rep => ({ start: 0, end: 1, mean_velocity: v, peak_velocity: v, rom: 0.5, partial })
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`)

test('fullReps drops partial and excluded', () => {
  const set = { reps: [rep(0.8), rep(0.5, true), rep(0.7), rep(0.6)], excluded: [2] }
  assert.deepEqual(fullReps(set).map((r) => r.mean_velocity), [0.8, 0.6])
})

test('best, meanOf, lossPct', () => {
  const reps = [rep(0.8), rep(0.7), rep(0.6)]
  assert.equal(best(reps), 0.8)
  close(meanOf(reps), 0.7)
  close(lossPct(reps), 25)
  assert.equal(lossPct([rep(0.8)]), 0)
  assert.equal(best([]), 0)
})

test('velocityAt interpolates and clamps', () => {
  const s = [{ t: 0, v: 0 }, { t: 1, v: 1 }, { t: 2, v: 0 }]
  close(velocityAt(s, 0.5), 0.5)
  close(velocityAt(s, 1.5), 0.5)
  assert.equal(velocityAt(s, -1), 0)
  assert.equal(velocityAt(s, 9), 0)
  assert.equal(velocityAt([], 1), 0)
})

test('regress', () => {
  const fit = regress([{ x: 100, y: 0.8 }, { x: 140, y: 0.4 }])!
  close(fit.slope, -0.01)
  close(fit.intercept, 1.8)
  assert.equal(regress([{ x: 100, y: 0.5 }, { x: 100, y: 0.6 }]), null)
})

test('kgToLb', () => close(kgToLb(100), 220.46226218))

test('velocityTrace of a constant 1 m/s climb', () => {
  const raw: [number, number][] = Array.from({ length: 20 }, (_, i) => [i * 0.01, i * 0.01])
  const v = velocityTrace(raw)
  close(v[10].v, 1)
  close(v[0].v, 0.6) // zero padding at the edge
})

const truth = (r: number) => 0.22 + 0.4 * (1 - Math.exp(-r / 5))
const failSet = (rpe: number, n: number, exercise = 'Squat') => ({
  exercise,
  rpe,
  reps: Array.from({ length: n }, (_, i) => rep(truth(10 - rpe + n - 1 - i))),
})
const rpeErr = (nSets: number) =>
  Math.abs(10 - estimateRpe([rep(truth(2))], rpeFit(Array.from({ length: nSets }, () => failSet(10, 6)), 'Squat'))!.rpe - 2)

test('squat starting curve reproduces published group means', () => {
  const fit = rpeFit([], 'Squat')
  ;[0.277, 0.335, 0.373, 0.407, 0.44, 0.467].forEach((v, rir) => {
    assert.ok(Math.abs(10 - estimateRpe([rep(v)], fit)!.rpe - rir) < 0.5, `rir ${rir}`)
  })
})

test('estimateRpe clamps to 5..10 and handles missing data', () => {
  const fit = rpeFit([], 'Squat')
  assert.equal(estimateRpe([rep(1)], fit)!.rpe, 5)
  assert.equal(estimateRpe([rep(0.05)], fit)!.rpe, 10)
  assert.equal(estimateRpe([], fit), null)
  assert.equal(rpeFit([], 'Curl'), null)
  assert.notEqual(rpeFit([failSet(10, 3, 'Curl')], 'Curl'), null)
})

test('logged RPEs personalise the curve', () => {
  assert.ok(rpeErr(3) < rpeErr(0))
  assert.ok(rpeErr(3) < 0.3)
})

test('a set logged at 7.75 trains as 2.25 in reserve', () => {
  const sets = Array.from({ length: 30 }, () => failSet(7.75, 4))
  assert.ok(Math.abs(estimateRpe([rep(truth(2.25))], rpeFit(sets, 'Squat'))!.rpe - 7.75) < 0.15)
})

test('rpeFit ignores sets rated under 6 and other exercises', () => {
  const base = rpeFit([failSet(10, 6)], 'Squat')
  assert.deepEqual(rpeFit([failSet(10, 6), failSet(5, 6)], 'Squat'), base)
  assert.deepEqual(rpeFit([failSet(10, 6), failSet(10, 6, 'Bench')], 'Squat'), base)
})

test('deadlift band is wider than squat band', () => {
  const band = (ex: string) => {
    const c = RPE_CURVES[ex]
    return estimateRpe([rep(c.v0 + c.a * (1 - Math.exp(-2 / 5)))], rpeFit([], ex))!.band
  }
  assert.ok(band('Deadlift') > band('Squat'))
})

test('rpePoints places reps by felt RPE; rpeSpeed and rpeText', () => {
  const sets = [{ exercise: 'Squat', rpe: 7.75, reps: [rep(0.5), rep(0.4)] }, { exercise: 'Squat', rpe: 5, reps: [rep(0.6)] }]
  assert.deepEqual(rpePoints(sets, 'Squat'), [{ rir: 3.25, v: 0.5 }, { rir: 2.25, v: 0.4 }])
  close(rpeSpeed({ v0: 0.28, a: 0.31 }, 0), 0.28)
  assert.equal(rpeText(null), '-')
  assert.equal(rpeText({ rpe: 5, band: 1 }), '≤5')
  assert.equal(rpeText({ rpe: 7.75, band: 0.8 }), '7.5–8 ±1')
})

test('placeVideo reads the stamp as start or end, whichever covers the set', () => {
  assert.deepEqual(placeVideo(100, 60, 110, 150), { start: 100, covered: 40 }) // stamped at its start
  assert.deepEqual(placeVideo(160, 60, 110, 150), { start: 100, covered: 40 }) // stamped at its end
  assert.ok(placeVideo(1000, 10, 110, 150).covered < 0) // a different video
  assert.deepEqual(placeVideo(100, 10, 0, 200), { start: 90, covered: 10 }) // a tie: stamped when it stopped
})

test('planLoad goes through the same 1RM', () => {
  close(planLoad(100, 5, 10, 5, 10, 33), 100) // same set back
  close(planLoad(100, 5, 10, 1, 10, 33), repsRM(100, 5, 0, 33)) // a max single is the 1RM
  close(planLoad(140, 3, 6, 5, 8, 33), 140) // 3 @ 6 and 5 @ 8 are both 7 reps from failure
  assert.ok(planLoad(140, 3, 6, 5, 9, 33) > 140) // harder target, heavier load
  assert.ok(planLoad(140, 3, 6, 5, 9, 25) > planLoad(140, 3, 6, 5, 9, 33)) // fewer reps per % (low k) lifts the same set heavier
})

test('rpeRange brackets off-step values', () => {
  assert.equal(rpeRange(7.75), '7.5\u20138')
  assert.equal(rpeRange(8), '8')
  assert.equal(rpeRange(8.5), '8.5')
  assert.equal(rpeRange(9.9), '9.5\u201310')
})

const DAY0 = Date.UTC(2026, 0, 1, 12) / 1000
const sq = RM_CURVES.Squat
const dl = RM_CURVES.Deadlift

test('median', () => {
  assert.equal(median([3, 1, 2]), 2)
  assert.equal(median([1, 2, 3, 4]), 2.5)
  assert.equal(median([]), 0)
})

test('repsRM', () => {
  close(repsRM(100, 1, 0, 33), 100)
  close(repsRM(100, 5, 0, 33), 100 * (1 + 4 / 33))
})

test('velRM caps and rejects light loads', () => {
  close(velRM(100, 0.36, 1.07, 0.36)!, 100)
  close(velRM(100, 0.2, 1.07, 0.36)!, 100)
  assert.equal(velRM(100, 1.0, 1.07, 0.36), null)
})

test('velRM reproduces published dataset means', () => {
  ;[[0.7, 0.641], [0.8, 0.552], [0.9, 0.455]].forEach(([share, v]) => {
    assert.ok(Math.abs(100 / velRM(100, v, sq.slope, sq.vmax)! - share) < 0.03, `squat ${share}`)
  })
  ;[[0.6, 0.649], [0.8, 0.41]].forEach(([share, v]) => {
    assert.ok(Math.abs(100 / velRM(100, v, dl.slope, dl.vmax)! - share) < 0.03, `deadlift ${share}`)
  })
})

test('setRir', () => {
  const fit = rpeFit([], 'Squat')
  const last = (v: number, extra = {}) => ({ exercise: 'Squat', start: DAY0, reps: [rep(0.6), rep(v)], ...extra })
  assert.equal(setRir(last(0.5, { rpe: 8 }), fit), 2)
  assert.equal(setRir(last(0.5, { rpe: 4 }), fit), null)
  assert.equal(setRir({ exercise: 'Deadlift', start: DAY0, reps: [rep(0.3)] }, rpeFit([], 'Deadlift')), null)
  assert.equal(setRir({ exercise: 'Deadlift', start: DAY0, rpe: 9, reps: [rep(0.3)] }, rpeFit([], 'Deadlift')), 1)
  const est = setRir(last(0.38), fit)!
  assert.ok(est > 1 && est < 3, `${est}`)
  assert.equal(setRir(last(0.9), fit), null)
})

test('setRM blends reps and velocity', () => {
  const set = { exercise: 'Squat', start: DAY0, load_kg: 100, reps: [rep(0.552), rep(0.5), rep(0.45), rep(0.4), rep(0.3)] }
  const fit = { k: 33, slope: 1.07, vmax: 0.36 }
  const byVel = velRM(100, 0.552, 1.07, 0.36)!
  close(setRM(set, fit, 0)!, (2 * repsRM(100, 5, 0, 33) + byVel) / 3)
  close(setRM(set, fit, null)!, byVel)
  close(setRM(set, { k: 31 }, 0)!, repsRM(100, 5, 0, 31))
  assert.equal(setRM({ ...set, load_kg: null }, fit, 0), null)
  assert.equal(setRM(set, { k: 31 }, null), null)
})

// One day = a 3-rep and a 10-rep set, both to failure, from a lifter with 1RM 200 and k 45.
const kDays = (n: number, w3 = 200 / (1 + 2 / 45), w10 = 200 / (1 + 9 / 45)) =>
  Array.from({ length: n }, (_, d) => [[3, w3], [10, w10]].map(([r, w], i) => ({
    exercise: 'Squat',
    start: DAY0 + d * 86400 + i * 600,
    load_kg: w,
    rpe: 10,
    reps: Array.from({ length: r }, () => rep(0.4)),
  }))).flat()

test('rmFit personalises k', () => {
  assert.equal(rmFit([], 'Squat').k, 33)
  const one = rmFit(kDays(1), 'Squat').k
  assert.ok(one > 33 && one < 45, `${one}`)
  assert.ok(Math.abs(rmFit(kDays(30), 'Squat').k - 45) < 1)
})

test('rmFit does not make a weaker variation agree with the main lift', () => {
  // Same day: a heavy triple of the main lift and a light set of a weaker variation, neither informative alone.
  const main = { exercise: 'Squat', start: DAY0, load_kg: 180, rpe: 9, reps: [rep(0.4), rep(0.4), rep(0.4)] }
  const weak = { exercise: 'Pause squat', lift: 'Squat', start: DAY0 + 600, load_kg: 120, rpe: 9, reps: Array.from({ length: 5 }, () => rep(0.4)) }
  assert.equal(rmFit([main, weak], 'Squat').k, 33)
})

test('rmFit clamps k', () => assert.equal(rmFit(kDays(30, 100, 150), 'Squat').k, 60))

test('rmFit personalises vmax', () => {
  const days = (n: number) => Array.from({ length: n }, (_, d) => ({
    exercise: 'Squat',
    start: DAY0 + d * 86400,
    load_kg: 160,
    rpe: 8.75,
    reps: [rep(0.3 + 0.2 / 1.07), ...Array.from({ length: 7 }, () => rep(0.3))],
  }))
  close(rmFit([], 'Squat').vmax!, 0.36)
  assert.ok(Math.abs(rmFit(days(3), 'Squat').vmax! - 0.33) < 1e-6)
  assert.ok(Math.abs(rmFit(days(27), 'Squat').vmax! - 0.3) < 0.01)
})

test('estimateRMs', () => {
  const curl = { exercise: 'Curl', start: DAY0, load_kg: 20, rpe: 9, reps: [rep(0.5), rep(0.4)] }
  const squat = { exercise: 'Squat', start: DAY0, load_kg: 100, rpe: 9, reps: [rep(0.5)] }
  const out = estimateRMs([curl, squat], 'Curl')
  assert.equal(out.length, 1)
  assert.equal(out[0].set, curl)
  close(out[0].rm, repsRM(20, 2, 1, 31))
})

test('variations train their main lift, sets with learn off train nothing', () => {
  const base = rpeFit([failSet(10, 6)], 'Squat')
  const pause = { ...failSet(9, 4, 'Pause squat'), lift: 'Squat' }
  assert.notDeepEqual(rpeFit([failSet(10, 6), pause], 'Squat'), base)
  assert.equal(rpePoints([pause], 'Squat').length, 4)
  assert.deepEqual(rpeFit([failSet(10, 6), { ...pause, learn: false }], 'Squat'), base)
  assert.deepEqual(rpeFit([failSet(10, 6), { ...failSet(9, 4), learn: false }], 'Squat'), base)
  // A set kept out of learning still gets its own 1RM estimate.
  const off = { exercise: 'Pause squat', lift: 'Squat', learn: false, start: DAY0, load_kg: 100, rpe: 9, reps: [rep(0.5)] }
  assert.equal(estimateRMs([off], 'Squat').length, 1)
  assert.equal(rmFit([off], 'Squat').k, 33)
})
