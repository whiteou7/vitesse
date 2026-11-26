const bytes = (s: string) => new TextEncoder().encode(s)

// Same as MAX_NETWORKS in firmware/include/config.h.
export const MAX_NETWORKS = 5

export type WifiNetwork = { ssid: string; password: string }

// What the tracker accepts, so a typo fails here and not after a BLE connection.
export function credsError(ssid: string, password: string) {
  if (!ssid || bytes(ssid).length > 32) return 'WiFi name must be 1 to 32 characters.'
  const n = bytes(password).length
  if (n && (n < 8 || n > 63)) return 'Password must be 8 to 63 characters, or empty for an open network.'
  return null
}

// Why a network can't be added to the list, or null when it can.
export function addError(list: WifiNetwork[], ssid: string, password: string) {
  if (list.length >= MAX_NETWORKS) return `The tracker keeps up to ${MAX_NETWORKS} networks. Remove one first.`
  return credsError(ssid, password)
}

// Adds a network, or replaces the password of one with the same name.
export function withNetwork(list: WifiNetwork[], ssid: string, password: string) {
  const i = list.findIndex((n) => n.ssid === ssid)
  return i < 0 ? [...list, { ssid, password }] : list.map((n, j) => (j === i ? { ssid, password } : n))
}

// base64 of "ssid\0password\0ssid\0password..." as UTF-8: the whole list in the format the
// tracker's BLE characteristic takes. It replaces the list saved on the tracker.
export const encodeNetworks = (list: WifiNetwork[]) =>
  btoa(String.fromCharCode(...bytes(list.map((n) => `${n.ssid}\0${n.password}`).join('\0'))))

export const encodeCreds = (ssid: string, password: string) => encodeNetworks([{ ssid, password }])

export type TrackerReply = { ok: boolean; text: string }

// The tracker's status notification: "ok:<ssid>", "wrongpw:<ssid>", "saved" or "bad".
export function describeReply(reply: string): TrackerReply {
  const [kind, ...rest] = reply.split(':')
  const ssid = rest.join(':')
  if (kind === 'ok') return { ok: true, text: ssid ? `Saved. The tracker joined ${ssid}, the strongest network in range.` : 'Saved. The tracker joined the network.' }
  if (kind === 'wrongpw') return { ok: false, text: `Saved, but ${ssid} refused the password. Fix it and send again.` }
  if (kind === 'saved') return { ok: true, text: 'Saved. None of these networks is in range right now, the tracker joins one when it is.' }
  if (kind === 'fail') return { ok: false, text: 'The tracker could not join that network. Check the name and password.' }
  if (kind === 'bad') return { ok: false, text: 'The tracker rejected the list. Check the names and passwords.' }
  return { ok: false, text: 'The tracker sent an unexpected reply. Try again.' }
}
