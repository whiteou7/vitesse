import { Platform } from 'react-native'
import * as ScreenOrientation from 'expo-screen-orientation'

// Locks the screen's rotation in the app. A browser follows the phone instead: iPhone Safari can't lock at all,
// and Chrome's lock would keep an installed web app stuck in portrait.
export const lockOrientation = (lock: ScreenOrientation.OrientationLock) =>
  Platform.OS === 'web' ? Promise.resolve() : ScreenOrientation.lockAsync(lock)
