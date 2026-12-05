import { Platform, ScrollView, View } from 'react-native'
import { LiftsCard } from '../../components/settings/LiftsCard'
import { RecordingCard } from '../../components/settings/RecordingCard'
import { RestTimerCard } from '../../components/settings/RestTimerCard'
import { ServerCard } from '../../components/settings/ServerCard'
import { TrackerWifiCard } from '../../components/settings/TrackerWifiCard'
import { UnitsCard } from '../../components/settings/UnitsCard'
import { Button } from '../../components/ui'
import { SettingsContext, useSettingsDraft } from '../../lib/settings'

export default function Settings() {
  const { draft, dirty, save } = useSettingsDraft()
  return (
    <SettingsContext.Provider value={draft}>
      <View style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 96, gap: 16 }} keyboardShouldPersistTaps="handled">
          <ServerCard />
          {Platform.OS !== 'web' && <TrackerWifiCard />}
          <UnitsCard />
          <RecordingCard />
          <RestTimerCard />
          <LiftsCard />
        </ScrollView>
        <Button
          title="Save"
          disabled={!dirty}
          onPress={save}
          style={{ position: 'absolute', right: 16, bottom: 16, paddingHorizontal: 28, elevation: 6, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 8, shadowOffset: { width: 0, height: 2 } }}
        />
      </View>
    </SettingsContext.Provider>
  )
}
