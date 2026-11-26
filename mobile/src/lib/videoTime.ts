// When an MP4/MOV video was recorded, and how long it is, from the file's own metadata. The web app needs this
// because a browser's file picker gives no capture date (iPhone sets a picked file's date to the moment it was picked).
//
// Sources, best first:
//  - com.apple.quicktime.creationdate: iPhone camera videos, local time with its zone, e.g. 2026-11-26T11:40:01+0700
//  - mvhd creation time: every MP4/MOV, seconds since 1904 in UTC (Android writes it too; 0 when unset)

export type ReadAt = (from: number, length: number) => Promise<Uint8Array>
export type VideoTime = { created: number | null; duration: number | null; source: 'apple' | 'mvhd' | null } // unix s, s

const MAC_EPOCH = 2082844800 // 1904-01-01 to 1970-01-01, s
const MAX_MOOV = 64 * 1024 * 1024
const YEAR_2005 = 1104537600

const type4 = (b: Uint8Array, at: number) => String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3])
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)

type Box = { type: string; start: number; body: number; end: number } // offsets within the buffer
function* boxes(b: Uint8Array, from = 0, to = b.length): Generator<Box> {
  const v = view(b)
  let at = from
  while (at + 8 <= to) {
    let size = v.getUint32(at)
    let body = at + 8
    if (size === 1) {
      if (at + 16 > to) return
      size = Number(v.getBigUint64(at + 8))
      body = at + 16
    } else if (size === 0) size = to - at
    if (size < body - at || at + size > to) return
    yield { type: type4(b, at + 4), start: at, body, end: at + size }
    at += size
  }
}

// "2026-11-26T11:40:01+0700" -> unix s. Safari's Date.parse wants the zone as +07:00.
export function parseAppleDate(text: string): number | null {
  const iso = text.trim().replace(/([+-]\d\d)(\d\d)$/, '$1:$2')
  const ms = Date.parse(iso)
  return Number.isFinite(ms) ? ms / 1000 : null
}

function mvhd(b: Uint8Array, box: Box) {
  const v = view(b)
  const version = b[box.body]
  const p = box.body + 4
  const created = version === 1 ? Number(v.getBigUint64(p)) : v.getUint32(p)
  const scale = version === 1 ? v.getUint32(p + 16) : v.getUint32(p + 8)
  const length = version === 1 ? Number(v.getBigUint64(p + 20)) : v.getUint32(p + 12)
  const unix = created - MAC_EPOCH
  return { created: unix > YEAR_2005 ? unix : null, duration: scale ? length / scale : null }
}

// QuickTime metadata: meta > keys (names) + ilst (values, by 1-based key index) > data.
function appleCreationDate(b: Uint8Array, meta: Box): number | null {
  // In moov it is a plain box; in udta an ISO full box with 4 bytes of version and flags first.
  let from = meta.body
  if (type4(b, from + 4) !== 'hdlr' && type4(b, from + 8) === 'hdlr') from += 4
  const v = view(b)
  let index = -1
  let ilst: Box | null = null
  for (const c of boxes(b, from, meta.end)) {
    if (c.type === 'keys') {
      const n = v.getUint32(c.body + 4)
      let at = c.body + 8
      for (let i = 1; i <= n && at + 8 <= c.end; i++) {
        const size = v.getUint32(at)
        if (size < 8) break
        const name = new TextDecoder().decode(b.subarray(at + 8, Math.min(at + size, c.end)))
        if (name === 'com.apple.quicktime.creationdate') index = i
        at += size
      }
    } else if (c.type === 'ilst') ilst = c
  }
  if (index < 0 || !ilst) return null
  for (const item of boxes(b, ilst.body, ilst.end)) {
    if (v.getUint32(item.start + 4) !== index) continue
    for (const d of boxes(b, item.body, item.end)) {
      if (d.type === 'data' && d.body + 8 <= d.end) return parseAppleDate(new TextDecoder().decode(b.subarray(d.body + 8, d.end)))
    }
  }
  return null
}

export function parseMoov(b: Uint8Array): VideoTime {
  let head: { created: number | null; duration: number | null } = { created: null, duration: null }
  let apple: number | null = null
  for (const c of boxes(b)) {
    if (c.type === 'mvhd') head = mvhd(b, c)
    else if (c.type === 'meta') apple ??= appleCreationDate(b, c)
    else if (c.type === 'udta') for (const u of boxes(b, c.body, c.end)) if (u.type === 'meta') apple ??= appleCreationDate(b, u)
  }
  if (apple != null) return { created: apple, duration: head.duration, source: 'apple' }
  return { created: head.created, duration: head.duration, source: head.created != null ? 'mvhd' : null }
}

// Walks the top-level boxes without reading the video data, then reads only the moov box.
export async function videoTime(read: ReadAt, size: number): Promise<VideoTime> {
  let at = 0
  while (at + 8 <= size) {
    const h = await read(at, Math.min(16, size - at))
    if (h.length < 8) break
    const v = view(h)
    let len = v.getUint32(0)
    let head = 8
    if (len === 1 && h.length >= 16) {
      len = Number(v.getBigUint64(8))
      head = 16
    } else if (len === 0) len = size - at
    if (len < head) break
    if (type4(h, 4) === 'moov') {
      if (len - head > MAX_MOOV) break
      return parseMoov(await read(at + head, len - head))
    }
    at += len
  }
  return { created: null, duration: null, source: null }
}

export const readBlob = (blob: Blob): ReadAt => async (from, length) => new Uint8Array(await blob.slice(from, from + length).arrayBuffer())
