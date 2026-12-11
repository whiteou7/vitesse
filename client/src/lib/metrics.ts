export type Rep = {
  start: number
  end: number
  mean_velocity: number
  peak_velocity: number
  rom: number // metres
  partial: boolean
}
export type Sample = { t: number; v: number }
export type Point = { x: number; y: number }

// A set's reps; `excluded` indexes (into set.reps) and partial reps are dropped.
export const fullReps = (set: { reps: Rep[]; excluded?: number[] }) =>
  set.reps.filter((r, i) => !r.partial && !set.excluded?.includes(i))

export const best = (reps: Rep[]) => (reps.length ? Math.max(...reps.map((r) => r.mean_velocity)) : 0)

export const meanOf = (reps: Rep[]) =>
  reps.length ? reps.reduce((s, r) => s + r.mean_velocity, 0) / reps.length : 0

// Velocity loss: fastest rep to the last rep, in percent.
export const lossPct = (reps: Rep[]) => {
  if (reps.length < 2) return 0
  const top = best(reps)
  return top > 0 ? ((top - reps[reps.length - 1].mean_velocity) / top) * 100 : 0
}

// Server samples are [t, position m] pairs; this is analysis.velocity(): gradient, then 5-sample moving average.
export function velocityTrace(raw: [number, number][]): Sample[] {
  const n = raw.length
  const g = raw.map(([t], i) => {
    const a = raw[Math.max(i - 1, 0)]
    const b = raw[Math.min(i + 1, n - 1)]
    return b[0] > a[0] ? (b[1] - a[1]) / (b[0] - a[0]) : 0
  })
  return raw.map(([t], i) => {
    let sum = 0
    for (let k = -2; k <= 2; k++) sum += g[i + k] ?? 0 // zero padded, like np.convolve mode="same"
    return { t, v: sum / 5 }
  })
}

// Velocity at time t (linear interpolation); samples sorted by t.
export function velocityAt(samples: Sample[], t: number) {
  if (!samples.length || t < samples[0].t) return 0
  let lo = 0
  let hi = samples.length - 1
  if (t >= samples[hi].t) return samples[hi].v
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (samples[mid].t <= t) lo = mid
    else hi = mid
  }
  const a = samples[lo]
  const b = samples[hi]
  return a.v + ((b.v - a.v) * (t - a.t)) / (b.t - a.t)
}

// Least squares y = slope * x + intercept; null when x has no spread.
export function regress(points: Point[]) {
  const n = points.length
  if (n < 2) return null
  const mx = points.reduce((s, p) => s + p.x, 0) / n
  const my = points.reduce((s, p) => s + p.y, 0) / n
  const sxx = points.reduce((s, p) => s + (p.x - mx) ** 2, 0)
  if (sxx === 0) return null
  const slope = points.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx
  return { slope, intercept: my - slope * mx }
}

export const kgToLb = (kg: number) => kg * 2.2046226218

// A gallery video's stamp (MediaStore DATE_TAKEN) is when recording stopped on some phones (Google Camera on a Pixel)
// and when it started on others. Whichever reading covers the given span more wins; a tie goes to the stop reading.
// What a picked video is placed against: the reps with 10 s either side (else the whole set), in server time.
export const repSpan = (set: { start: number; stop?: number; reps: { start: number; end: number }[] }): [number, number] =>
  set.reps.length ? [set.start + set.reps[0].start - 10, set.start + set.reps[set.reps.length - 1].end + 10] : [set.start, set.stop ?? set.start]

export function placeVideo(stamp: number, duration: number, from: number, to: number) {
  const covered = (start: number) => Math.min(start + duration, to) - Math.max(start, from)
  return covered(stamp - duration) >= covered(stamp)
    ? { start: stamp - duration, covered: covered(stamp - duration) }
    : { start: stamp, covered: covered(stamp) }
}

// RPE from last-rep velocity: v(RIR) = v0 + a * (1 - e^(-RIR/TAU)), RPE = 10 - RIR.
// Starting curves per lift come from public datasets (squat: Jukic 2024, bench: Robinson 2023, deadlift: Lake 2017).
// shortcut: one curve per lift for all loads and a fixed TAU; split by load if a lifter's logged sets show it matters.
const TAU = 5
const SCATTER = 0.045 // m/s, rep-to-rep spread around a lifter's own curve
export const RPE_CURVES: Record<string, { v0: number; a: number }> = {
  Squat: { v0: 0.28, a: 0.31 },
  Bench: { v0: 0.17, a: 0.24 },
  Deadlift: { v0: 0.3, a: 0.15 },
}
const bend = (rir: number) => 1 - Math.exp(-rir / TAU)
export type RpeFit = { v0: number; a: number; scatter: number }

// lift: the main lift a variation counts toward (Pause squat -> Squat); missing means the exercise is a main lift.
// learn: false keeps a set (a misgrooved one, say) out of the learned constants. It still gets estimates.
export type RpeSet = { exercise?: string; lift?: string; learn?: boolean; rpe?: number | null; reps: Rep[]; excluded?: number[] }
export const liftOf = (s: { exercise?: string; lift?: string }) => s.lift ?? s.exercise
// Whether a set trains the constants of `exercise` (a main lift).
const teaches = (s: RpeSet, exercise: string) => liftOf(s) === exercise && s.learn !== false

// Reps of the sets with a felt RPE of 6 or more: rep j from the end has 10 - rpe + j in reserve.
export function rpePoints(sets: RpeSet[], exercise: string) {
  const out: { rir: number; v: number }[] = []
  for (const s of sets) {
    if (!teaches(s, exercise) || s.rpe == null || s.rpe < 6) continue
    const reps = fullReps(s)
    reps.forEach((r, i) => {
      const rir = 10 - s.rpe! + (reps.length - 1 - i)
      if (rir <= 8) out.push({ rir, v: r.mean_velocity })
    })
  }
  return out
}

export const rpeSpeed = (c: { v0: number; a: number }, rir: number) => c.v0 + c.a * bend(rir)

export function rpeFit(sets: RpeSet[], exercise: string): RpeFit | null {
  const own: Point[] = rpePoints(sets, exercise).map((p) => ({ x: bend(p.rir), y: p.v }))
  const prior = RPE_CURVES[exercise] ?? (own.length ? RPE_CURVES.Squat : null)
  if (!prior) return null
  const fit = regress([...[0, 2, 5].map((r) => ({ x: bend(r), y: prior.v0 + prior.a * bend(r) })), ...own])
  const { v0, a } = fit && fit.slope >= 0.02 ? { v0: fit.intercept, a: fit.slope } : prior
  const sse = own.reduce((t, p) => t + (p.y - v0 - a * p.x) ** 2, 0)
  return { v0, a, scatter: Math.sqrt((3 * SCATTER ** 2 + sse) / (3 + own.length)) }
}

// Reps are the set's full reps; the last one decides. RPE 5 means "5 or lower".
export function estimateRpe(reps: Rep[], fit: RpeFit | null) {
  if (!fit || !reps.length) return null
  const u = (reps[reps.length - 1].mean_velocity - fit.v0) / fit.a
  const rir = u <= 0 ? 0 : u >= bend(5) ? 5 : -TAU * Math.log(1 - u)
  return { rpe: 10 - rir, band: fit.scatter / ((fit.a / TAU) * Math.exp(-rir / TAU)) }
}

// Half-step values show as is, others as their half-step bracket.
export const rpeRange = (x: number) => {
  const lo = Math.floor(x * 2) / 2
  return lo === x ? String(x) : `${lo}\u2013${lo + 0.5}`
}

// An estimate as the app shows it: '\u22645', or its half-step bracket and band.
export const rpeText = (e: { rpe: number; band: number } | null) =>
  !e ? '-' : e.rpe <= 5 ? '\u22645' : `${rpeRange(e.rpe)} \u00b1${Math.round(e.band * 2) / 2}`

// 1RM per set from two estimates: reps + reps in reserve, and fastest-rep velocity.
// Constants per lift from public datasets (squat: Jukic 2024, deadlift: Shaw 2022, rep constants: Nuzzo 2023).
// k: rep constant. slope: share of 1RM lost per m/s. vmax: fastest-rep speed at 1RM on the lifter's line.
// shortcut: bench slope is unverified and slope is not personalised; fit it per lifter once sets at several loads show it is off.
export const RM_CURVES: Record<string, { k: number; slope: number; vmax: number }> = {
  Squat: { k: 33, slope: 1.07, vmax: 0.36 },
  Bench: { k: 30, slope: 0.65, vmax: 0.17 },
  Deadlift: { k: 31, slope: 0.82, vmax: 0.18 },
}
const RM_K = 31 // rep constant for lifts without a curve
export type RmFit = { k: number; slope?: number; vmax?: number }
export type RmSet = RpeSet & { start: number; load_kg?: number | null }

export const median = (xs: number[]) => {
  if (!xs.length) return 0
  const s = [...xs].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

export const repsRM = (load: number, reps: number, rir: number, k: number) => load * (1 + (reps + rir - 1) / k)

// Load for a planned set from a done one: both go through the reps formula to the same 1RM.
export const planLoad = (load: number, reps: number, rpe: number, toReps: number, toRpe: number, k: number) =>
  repsRM(load, reps, 10 - rpe, k) / repsRM(1, toReps, 10 - toRpe, k)

export function velRM(load: number, v: number, slope: number, vmax: number): number | null {
  const share = 1 - slope * (v - vmax)
  if (share < 0.55) return null // the constants are only checked at 60 to 90 % of 1RM
  return load / Math.min(share, 1) // a completed rep means the 1RM is at least the load
}

// Reps in reserve for the 1RM formula.
export function setRir(set: RmSet, fit: RpeFit | null): number | null {
  if (set.rpe != null) return set.rpe >= 5 ? 10 - set.rpe : null
  if (liftOf(set) === 'Deadlift') return null // the velocity RPE estimate is too loose for the deadlift
  const est = estimateRpe(fullReps(set), fit)
  return est && est.rpe > 5 ? 10 - est.rpe : null
}

// Personal k and vmax from the lifter's own sets, no 1RM test needed.
export function rmFit(sets: RmSet[], exercise: string): RmFit {
  const curve = RM_CURVES[exercise]
  const k0 = curve?.k ?? RM_K
  const rpe = rpeFit(sets, exercise)
  const days = new Map<string, { w: number; r: number; v: number }[]>()
  for (const s of sets) {
    if (!teaches(s, exercise) || s.load_kg == null) continue
    const reps = fullReps(s)
    const rir = reps.length ? setRir(s, rpe) : null
    if (rir == null) continue
    const day = new Date(s.start * 1000).toDateString() + '|' + s.exercise // a variation has its own 1RM, so only its own sets must agree
    if (!days.has(day)) days.set(day, [])
    days.get(day)!.push({ w: s.load_kg, r: reps.length + rir, v: best(reps) })
  }
  // The sets of one day should imply the same 1RM; the starting constant counts as 20 weight.
  let sxx = 0
  let sxy = 0
  for (const rows of days.values()) {
    if (rows.length < 2) continue
    const mw = rows.reduce((t, x) => t + x.w, 0) / rows.length
    const W = rows.map((x) => x.w / mw)
    const Q = rows.map((x, i) => W[i] * (x.r - 1))
    const mq = Q.reduce((t, q) => t + q, 0) / Q.length
    const mW = W.reduce((t, q) => t + q, 0) / W.length
    Q.forEach((q, i) => {
      sxx += (q - mq) ** 2
      sxy += (q - mq) * (W[i] - mW)
    })
  }
  const u = (20 / k0 - sxy) / (20 + sxx)
  const k = u > 0 ? Math.min(60, Math.max(15, 1 / u)) : 60
  if (!curve) return { k }
  // Velocity should agree with the reps estimate; the starting vmax counts as 3 sets.
  let total = 3 * curve.vmax
  let n = 3
  for (const rows of days.values()) {
    const dayRm = median(rows.map((x) => repsRM(x.w, x.r, 0, k)))
    for (const x of rows) {
      total += x.v - (1 - x.w / dayRm) / curve.slope
      n++
    }
  }
  return { k, slope: curve.slope, vmax: total / n }
}

export function setRM(set: RmSet, fit: RmFit, rir: number | null): number | null {
  const reps = fullReps(set)
  if (set.load_kg == null || !reps.length) return null
  const byReps = rir != null ? repsRM(set.load_kg, reps.length, rir, fit.k) : null
  const byVel = fit.slope != null && fit.vmax != null ? velRM(set.load_kg, best(reps), fit.slope, fit.vmax) : null
  if (byReps != null && byVel != null) return (2 * byReps + byVel) / 3
  return byReps ?? byVel
}

// `sets` is the lifter's whole history.
export function estimateRMs<T extends RmSet>(sets: T[], exercise: string): { set: T; rm: number }[] {
  const fit = rmFit(sets, exercise)
  const rpe = rpeFit(sets, exercise)
  const out: { set: T; rm: number }[] = []
  for (const s of sets) {
    if (liftOf(s) !== exercise) continue
    const rm = setRM(s, fit, fullReps(s).length ? setRir(s, rpe) : null)
    if (rm != null) out.push({ set: s, rm })
  }
  return out
}
