import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sendChunks } from './chunks.ts'

const reply = (status: number, body: object) => ({ status, body: JSON.stringify(body) })
const noWait = async () => {}

test('resumes where the server is after a 409 and a network error', async () => {
  const replies = [reply(200, { received: 10 }), reply(409, { received: 5 }), new Error('net'), reply(200, { done: true })]
  const froms: number[] = []
  const done = await sendChunks(0, 20, { cancelled: false }, async (from) => {
    froms.push(from)
    const r = replies.shift()!
    if (r instanceof Error) throw r
    return r
  }, noWait)
  assert.equal(done, true)
  assert.deepEqual(froms, [0, 10, 5, 5])
})

test('gives up after 4 failures in a row', async () => {
  let calls = 0
  await assert.rejects(sendChunks(0, 20, { cancelled: false }, async () => (calls++, reply(500, { error: 'boom' })), noWait), /boom/)
  assert.equal(calls, 4)
})

test('stops when cancelled', async () => {
  const run = { cancelled: false }
  const done = await sendChunks(0, 20, run, async () => ((run.cancelled = true), reply(200, { received: 10 })), noWait)
  assert.equal(done, false)
})
