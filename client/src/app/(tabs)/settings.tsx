import { Platform, ScrollView } from 'react-native'
import { LiftsCard } from '../../components/settings/LiftsCard'
import { RecordingCard } from '../../components/settings/RecordingCard'
import { RestTimerCard } from '../../components/settings/RestTimerCard'
import { ServerCard } from '../../components/settings/ServerCard'
import { TrackerWifiCard } from '../../components/settings/TrackerWifiCard'
import { UnitsCard } from '../../components/settings/UnitsCard'

export default function Settings() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16 }} keyboardShouldPersistTaps="handled">
      <ServerCard />
      {Platform.OS !== 'web' && <TrackerWifiCard />}
      <UnitsCard />
      <RecordingCard />
      <RestTimerCard />
      <LiftsCard />
    </ScrollView>
  )
}
