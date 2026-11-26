import type { WifiNetwork } from '../lib/wifiCreds'

// Browsers (Safari above all) can't reach the tracker over Bluetooth. On the web the tracker's WiFi is set
// from its own hotspot page instead (see the Tracker WiFi card in Settings).
export async function sendWifi(_networks: WifiNetwork[]): Promise<string> {
  throw new Error('Bluetooth setup is only in the Android app. Use the tracker\'s setup hotspot instead.')
}
