import test from 'node:test'
import assert from 'node:assert/strict'
import { dayRM, rmTrend } from './trends.ts'
import type { RmSet } from './metrics.ts'

test('dayRM averages the 3 highest', () => {
  assert.equal(dayRM([150, 200, 190, 180, 120]), 190)
  assert.equal(dayRM([100, 110]), 105)
})

test('rmTrend keeps the same date in different years apart', () => {
  const at = (y: number) => new Date(y, 10, 30, 12).getTime() / 1000
  const set = (start: number): RmSet => ({ exercise: 'Curl', start, load_kg: 20, rpe: 8, reps: [{ start: 0, end: 1, mean_velocity: 0.5, peak_velocity: 0.7, rom: 0.5, partial: false }] })
  const { rmDays } = rmTrend([set(at(2025)), set(at(2026))], 'Curl', 'Curl', (kg) => kg)
  assert.equal(rmDays.length, 2)
})
