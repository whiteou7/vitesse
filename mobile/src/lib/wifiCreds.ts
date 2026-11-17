const bytes = (s: string) => new TextEncoder().encode(s)

// What the tracker accepts, so a typo fails here and not after a BLE connection.
export function credsError(ssid: string, password: string) {
  if (!ssid || bytes(ssid).length > 32) return 'WiFi name must be 1 to 32 characters.'
  const n = bytes(password).length
  if (n && (n < 8 || n > 63)) return 'Password must be 8 to 63 characters, or empty for an open network.'
  return null
}

// base64 of "ssid\0password" as UTF-8, the format the tracker's BLE characteristic takes.
export const encodeCreds = (ssid: string, password: string) =>
  btoa(String.fromCharCode(...bytes(`${ssid}\0${password}`)))
