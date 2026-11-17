import { PermissionsAndroid, Platform, type Permission } from 'react-native'
import { BleManager, type Device } from 'react-native-ble-plx'
import { encodeCreds } from './wifiCreds'

// Same UUIDs as firmware/src/main.cpp.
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
    reject(new Error('Tracker not found. Press its button so the screen shows BLE config.'))
  }, SCAN_MS)
  manager.startDeviceScan([SERVICE], null, (error, device) => {
    if (!error && !device) return
    clearTimeout(timer)
    manager.stopDeviceScan()
    if (device) resolve(device)
    else reject(error)
  })
})

// Sends the credentials, and resolves with what the tracker reports: 'ok', 'fail' or 'bad'.
export async function sendWifi(ssid: string, password: string) {
  await askPermissions()
  if ((await manager.state()) !== 'PoweredOn') throw new Error('Turn on Bluetooth first.')
  const device = await findTracker()
  try {
    await device.connect({ requestMTU: 185 })
    await device.discoverAllServicesAndCharacteristics()
    return await new Promise<string>((resolve, reject) => {
      setTimeout(() => reject(new Error('No answer from the tracker.')), RESULT_MS)
      device.monitorCharacteristicForService(SERVICE, STATUS, (error, c) => {
        if (c?.value) resolve(atob(c.value))
        else if (error) reject(error)
      })
      device.writeCharacteristicWithResponseForService(SERVICE, CREDS, encodeCreds(ssid, password)).catch(reject)
    })
  } finally {
    await device.cancelConnection().catch(() => {})
  }
}
