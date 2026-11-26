import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseAppleDate, readBlob, videoTime } from './videoTime.ts'

const enc = new TextEncoder()
const u32 = (n: number) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n); return b }
const cat = (...parts: Uint8Array[]) => { const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) { out.set(p, at); at += p.length } return out }
const box = (type: string, ...body: Uint8Array[]) => { const b = cat(...body); return cat(u32(8 + b.length), enc.encode(type), b) }
const MAC = 2082844800
const mvhd = (created: number, scale: number, length: number) => box('mvhd', u32(0), u32(created ? created + MAC : 0), u32(0), u32(scale), u32(length), new Uint8Array(80))
const appleMeta = (date: string) =>
  box('meta',
    box('hdlr', u32(0), u32(0), enc.encode('mdta'), new Uint8Array(12)),
    box('keys', u32(0), u32(2), cat(u32(8 + 4), enc.encode('mdta'), enc.encode('abcd')), cat(u32(8 + 32), enc.encode('mdta'), enc.encode('com.apple.quicktime.creationdate'))),
    box('ilst', cat(u32(8 + 8 + 8 + 4), u32(1), box('data', u32(1), u32(0), enc.encode('xxxx'))), cat(u32(8 + 8 + 8 + date.length), u32(2), box('data', u32(1), u32(0), enc.encode(date)))))
const file = (...top: Uint8Array[]) => new Blob([cat(...top)])
const read = async (b: Blob) => videoTime(readBlob(b), b.size)

test('iPhone date wins over mvhd, with its zone', async () => {
  const b = file(box('ftyp', enc.encode('qt  ')), box('mdat', new Uint8Array(5000)), box('moov', mvhd(1_700_000_000, 600, 6000), appleMeta('2026-11-26T11:40:01+0700')))
  const t = await read(b)
  assert.equal(t.source, 'apple')
  assert.equal(t.created, Date.UTC(2026, 10, 26, 4, 40, 1) / 1000)
  assert.equal(t.duration, 10)
})

test('mvhd time when there is no Apple date (moov before mdat)', async () => {
  const t = await read(file(box('ftyp', enc.encode('isom')), box('moov', mvhd(1_790_000_000, 1000, 42_500)), box('mdat', new Uint8Array(100))))
  assert.deepEqual(t, { created: 1_790_000_000, duration: 42.5, source: 'mvhd' })
})

test('unset mvhd time gives no time but keeps the length', async () => {
  const t = await read(file(box('moov', mvhd(0, 30, 300))))
  assert.deepEqual(t, { created: null, duration: 10, source: null })
})

test('not a video', async () => {
  assert.deepEqual(await read(new Blob([enc.encode('hello world, not an mp4 file')])), { created: null, duration: null, source: null })
})

test('Apple dates in the forms iPhones write', () => {
  assert.equal(parseAppleDate('2026-11-26T11:40:01+0700'), Date.UTC(2026, 10, 26, 4, 40, 1) / 1000)
  assert.equal(parseAppleDate('2026-11-26T04:40:01Z'), Date.UTC(2026, 10, 26, 4, 40, 1) / 1000)
  assert.equal(parseAppleDate('nonsense'), null)
})
