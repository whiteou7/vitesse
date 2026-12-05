import { useEffect } from 'react'
import { Platform, ScrollView, View } from 'react-native'
import { LiftsCard } from '../../components/settings/LiftsCard'
import { RecordingCard } from '../../components/settings/RecordingCard'
import { RestTimerCard } from '../../components/settings/RestTimerCard'
import { ServerCard } from '../../components/settings/ServerCard'
import { TrackerWifiCard } from '../../components/settings/TrackerWifiCard'
import { UnitsCard } from '../../components/settings/UnitsCard'
import { Button } from '../../components/ui'
import { SettingsContext, unsaved, useSettingsDraft } from '../../lib/settings'
import { theme as t } from '../../lib/theme'

export default function Settings() {
  const { draft, dirty, save, discard, version } = useSettingsDraft()
  useEffect(() => {
    unsaved.discard = dirty ? discard : null
    // Closing or reloading the browser tab gets the browser's own leave warning.
    const warn = (e: Event) => e.preventDefault()
    if (dirty && Platform.OS === 'web') window.addEventListener('beforeunload', warn)
    return () => {
      unsaved.discard = null
      if (Platform.OS === 'web') window.removeEventListener('beforeunload', warn)
    }
  }, [dirty])
  return (
    <SettingsContext.Provider value={draft}>
      <View style={{ flex: 1 }}>
        <ScrollView key={version} contentContainerStyle={{ padding: 16, paddingBottom: 104, gap: 16 }} keyboardShouldPersistTaps="handled">
          <ServerCard />
          {Platform.OS !== 'web' && <TrackerWifiCard />}
          <UnitsCard />
          <RecordingCard />
          <RestTimerCard />
          <LiftsCard />
        </ScrollView>
        <Button
          title={dirty ? 'Save changes' : 'Saved'}
          disabled={!dirty}
          onPress={save}
          style={{
            position: 'absolute',
            right: 16,
            bottom: 16,
            minHeight: 56,
            paddingHorizontal: 28,
            borderRadius: 28,
            boxShadow: dirty ? `0 0 0 3px ${t.accent}55, 0 6px 16px #000a` : '0 4px 12px #0008',
          }}
        />
      </View>
    </SettingsContext.Provider>
  )
}
