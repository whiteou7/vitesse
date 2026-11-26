import type { SetSummary } from '../services/api'
import { estimateRMs, estimateRpe, fullReps, rpeFit } from './metrics'
import { mainLiftOf, withLifts, type Settings } from './settings'

export type Estimate = { rpe: ReturnType<typeof estimateRpe>; rm?: number }

// Estimated RPE and 1RM for every set in the history. A set with a felt RPE stays out of its own RPE estimate.
// Variations use their main lift's constants.
export function historyEstimates(settings: Settings, sets: SetSummary[]) {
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
}

// Estimated RPE and 1RM for one set, from the rest of the history.
export function setEstimate(settings: Settings, id: string, set: SetSummary, all: SetSummary[]) {
  const lift = mainLiftOf(settings, set.exercise) ?? set.exercise ?? '' // a variation uses its main lift's constants
  const others = all.filter((s) => s.id !== id)
  const rpe = estimateRpe(fullReps(set), rpeFit(withLifts(settings, others), lift)) // the viewed set stays out of its own training data
  const rm = estimateRMs(withLifts(settings, [...others, set]), lift).find((x) => x.set.id === id)?.rm // the live set replaces its stale copy
  return { rpe, rm }
}
