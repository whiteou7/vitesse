import { Tabs } from 'expo-router'
import { theme as t } from '../../lib/theme'
import { InfoButton } from '../../components/ui'
import { confirm } from '../../lib/confirm'
import { unsaved } from '../../lib/settings'
import type { HelpTopic } from '../../lib/help'

const info = (topic: HelpTopic) => ({ headerRight: () => <InfoButton topic={topic} style={{ marginRight: 16 }} /> })

export default function TabsLayout() {
  return (
    <Tabs
      // Leaving Settings with unsaved changes asks first.
      screenListeners={({ navigation, route }) => ({
        tabPress: (e) => {
          const discard = unsaved.discard
          if (!discard || route.name === 'settings') return
          e.preventDefault()
          confirm('Unsaved changes', 'Discard your settings changes?', 'Discard', () => {
            discard()
            navigation.navigate(route.name)
          })
        },
      })}
      screenOptions={{
        headerStyle: { backgroundColor: t.surface },
        headerTintColor: t.text,
        sceneStyle: { backgroundColor: t.bg },
        tabBarStyle: { backgroundColor: t.surface, borderTopColor: t.border },
        tabBarActiveTintColor: t.accent,
        tabBarInactiveTintColor: t.textMuted,
        tabBarIconStyle: { display: 'none' },
        tabBarLabelStyle: { fontSize: 14, fontWeight: '600' },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Record', headerShown: false }} />
      <Tabs.Screen name="timer" options={{ title: 'Timer', ...info('timer') }} />
      <Tabs.Screen name="load" options={{ title: 'Load', ...info('load') }} />
      <Tabs.Screen name="history" options={{ title: 'History', ...info('history') }} />
      <Tabs.Screen name="trends" options={{ title: 'Trends', ...info('trends') }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings', ...info('settings') }} />
    </Tabs>
  )
}
