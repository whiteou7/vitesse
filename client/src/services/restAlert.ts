import { requireOptionalNativeModule } from 'expo'
import * as Notifications from 'expo-notifications'
import { AppState, Platform, Vibration } from 'react-native'

// The notification that buzzes when the rest timer runs out, so it works with the app in the background or the
// screen off. restAlert.web.ts is the browser version, which has none.

const CHANNEL = 'rest-timer-alarm' // Android fixes a channel's sound and vibration when it is made, so a change needs a new id
const OLD_CHANNELS = ['rest-timer'] // shortcut: drop once every install has run this
const BUZZ = [0, 600, 300, 600, 300, 600] // ms: wait, buzz, pause, ...

// The buzz and tone in the app. Android: as an alarm (modules/alarm-vibrate), so they aren't muted with media
// vibration or on vibrate. Elsewhere only a buzz.
const alarm = requireOptionalNativeModule<{ vibrate(pattern: number[]): void; ring(): void; stopRing(): void }>('AlarmVibrate')
export function buzz() {
  if (!alarm) return Vibration.vibrate(BUZZ) // iOS buzzes once whatever the pattern
  alarm.vibrate(BUZZ)
  alarm.ring()
}
export function stopBuzz() {
  Vibration.cancel()
  alarm?.stopRing()
}

// In the app the timer screen shows and buzzes by itself, so the notification stays quiet then.
// Away, the app buzzes and rings by itself too: as an alarm, it isn't muted on vibrate or with notification
// vibration off. Android keeps alarm usage on channels only for system apps. If the app was closed, the
// notification's own sound and buzz are all there is.
Notifications.setNotificationHandler({
  handleNotification: async () => {
    const away = AppState.currentState !== 'active'
    if (away && alarm) buzz()
    return { shouldShowBanner: away, shouldShowList: away, shouldPlaySound: away && !alarm, shouldSetBadge: false }
  },
})

let ready: Promise<boolean> | null = null
// Asks for notification permission once and makes the channel. Resolves to whether notifications may show.
function prepare() {
  ready ??= (async () => {
    if (Platform.OS === 'android') {
      await Promise.all(OLD_CHANNELS.map((c) => Notifications.deleteNotificationChannelAsync(c).catch(() => {})))
      await Notifications.setNotificationChannelAsync(CHANNEL, {
        name: 'Rest timer',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: BUZZ,
        enableVibrate: true,
        sound: 'default',
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      })
    }
    const cur = await Notifications.getPermissionsAsync()
    return cur.granted || (cur.canAskAgain && (await Notifications.requestPermissionsAsync()).granted)
  })().catch(() => false)
  return ready
}

let pending: Promise<string | null> = Promise.resolve(null)

// Schedules the alert for `endAt` (ms), replacing any earlier one.
export function scheduleRestAlert(endAt: number) {
  const prev = pending
  pending = (async () => {
    await cancelOne(prev)
    if (!(await prepare()) || endAt <= Date.now()) return null
    return Notifications.scheduleNotificationAsync({
      content: { title: 'Rest is over', body: 'Time for your next set.', sound: 'default', vibrate: BUZZ, priority: Notifications.AndroidNotificationPriority.MAX },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(endAt), channelId: CHANNEL },
    })
  })().catch(() => null)
}

export function cancelRestAlert() {
  const prev = pending
  pending = cancelOne(prev).then(() => null)
}

const cancelOne = async (p: Promise<string | null>) => {
  const id = await p
  if (!id) return
  await Notifications.cancelScheduledNotificationAsync(id).catch(() => {})
  await Notifications.dismissNotificationAsync(id).catch(() => {}) // one already showing goes too
}
