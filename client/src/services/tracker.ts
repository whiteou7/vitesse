import { PermissionsAndroid, Platform, type Permission } from 'react-native'
import { BleManager, type Device } from 'react-native-ble-plx'
import { encodeNetworks, type WifiNetwork } from '../lib/wifiCreds'

// Same UUIDs as firmware/src/setup_portal.cpp.
const SERVICE = '7c1f0001-3a5e-4c8e-9b1d-2f6a8e4d5b10'
const CREDS = '7c1f0002-3a5e-4c8e-9b1d-2f6a8e4d5b10'
const STATUS = '7c1f0003-3a5e-4c8e-9b1d-2f6a8e4d5b10'

const SCAN_MS = 15000
const RESULT_MS = 60000 // covers the Android pairing prompt and the tracker's 15 s WiFi test

const manager = new BleManager()

async function askPermissions() {
  const P = PermissionsAndroid.PERMISSIONS
  const wanted: Permission[] = Number(Platform.Version) >= 31 ? [P.BLUETOOTH_SCAN, P.BLUETOOTH_CONNECT] : [P.ACCESS_FINE_LOCATION]
  const got = await PermissionsAndroid.requestMultiple(wanted)
  if (wanted.some((p) => got[p] !== 'granted')) throw new Error('Allow Nearby devices to reach the tracker.')
}

const findTracker = () => new Promise<Device>((resolve, reject) => {
  const timer = setTimeout(() => {
    manager.stopDeviceScan()
    reject(new Error('Tracker not found. Its Bluetooth is only on for 2 minutes after it starts, and only without WiFi or with a weak signal. Restart it, or press its button until the screen says Setup, then try again.'))
  }, SCAN_MS)
  manager.startDeviceScan([SERVICE], null, (error, device) => {
    if (!error && !device) return
    clearTimeout(timer)
    manager.stopDeviceScan()
    if (device) resolve(device)
    else reject(error)
  })
})

// Sends the whole network list, which replaces the one saved on the tracker. Resolves with
// the tracker's reply: 'ok:<ssid>', 'wrongpw:<ssid>', 'saved' or 'bad' (see describeReply).
export async function sendWifi(networks: WifiNetwork[]) {
  await askPermissions()
  if ((await manager.state()) !== 'PoweredOn') throw new Error('Turn on Bluetooth first.')
  const device = await findTracker()
  try {
    await device.connect({ requestMTU: 517 }) // 5 networks fit in one write
    await device.discoverAllServicesAndCharacteristics()
    return await new Promise<string>((resolve, reject) => {
      setTimeout(() => reject(new Error('No answer from the tracker.')), RESULT_MS)
      device.monitorCharacteristicForService(SERVICE, STATUS, (error, c) => {
        if (c?.value) resolve(atob(c.value))
        else if (error) reject(error)
      })
      device.writeCharacteristicWithResponseForService(SERVICE, CREDS, encodeNetworks(networks)).catch(reject)
    })
  } finally {
    await device.cancelConnection().catch(() => {})
  }
}
