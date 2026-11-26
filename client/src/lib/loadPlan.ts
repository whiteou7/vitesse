import { planLoad, repsRM } from './metrics'

// The Load tab's inputs as typed: Have (the last warmup) and Want (the main set).
export type LoadInputs = { w: string; reps: string; rpe: string; toReps: string; toRpe: string }
export const EMPTY_INPUTS: LoadInputs = { w: '', reps: '', rpe: '', toReps: '', toRpe: '' }

const num = (v: string) => parseFloat(v.replace(',', '.'))

// e1RM once Have is filled in, and the main set's load once Want is too. k is the lift's rep constant.
export function planFromInputs(f: LoadInputs, k: number) {
  const [w, reps, rpe, toReps, toRpe] = [f.w, f.reps, f.rpe, f.toReps, f.toRpe].map(num)
  const filled = Object.values(f).every((v) => v.trim())
  const have = w > 0 && Number.isInteger(reps) && reps >= 1 && reps <= 30 && rpe >= 1 && rpe <= 10
  const e1rm = have ? repsRM(w, reps, 10 - rpe, k) : null
  const valid = have && Number.isInteger(toReps) && toReps >= 1 && toReps <= 30 && toRpe >= 5 && toRpe <= 10
  const planned = valid ? planLoad(w, reps, rpe, toReps, toRpe, k) : null
  return { filled, e1rm, planned }
}
