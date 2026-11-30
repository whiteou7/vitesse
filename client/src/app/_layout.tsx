import { Stack } from 'expo-router'
import * as ScreenOrientation from 'expo-screen-orientation'
import { useEffect } from 'react'
import { InfoButton } from '../components/ui'
import { StatusBar } from 'expo-status-bar'
import { lockOrientation } from '../lib/orientation'
import { SettingsProvider } from '../lib/settings'
import { theme as t } from '../lib/theme'
import { TimerProvider } from '../lib/timer'

export default function RootLayout() {
  // Portrait everywhere; the Record screen unlocks landscape on its own.
  useEffect(() => {
    lockOrientation(ScreenOrientation.OrientationLock.PORTRAIT_UP).catch(() => {})
  }, [])
  return (
    <SettingsProvider>
      <TimerProvider>
        <StatusBar style="light" />
        <Stack screenOptions={{ headerStyle: { backgroundColor: t.surface }, headerTintColor: t.text, contentStyle: { backgroundColor: t.bg } }}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="set/[id]" options={{ title: 'Set', headerRight: () => <InfoButton topic="set" /> }} />
        </Stack>
      </TimerProvider>
    </SettingsProvider>
  )
}
