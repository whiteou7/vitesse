import { Text, View } from 'react-native'
import type { Status } from '../../services/api'
import { theme as t } from '../../lib/theme'
import { rs } from './styles'

// Green dot when the tracker is ready, red when it or the server can't be reached. While online it also shows
// the tracker's signal and battery, and flags a restart caused by a supply dip (brownout).
export const TrackerStatus = ({ status, recording }: { status: Status | null; recording: boolean }) => {
  const h = status?.device_online ? status.tracker : null
  return (
    <View style={[rs.row, rs.panel, { flexWrap: 'nowrap', flexShrink: 1, minHeight: 48, paddingVertical: 8 }]}>
      <View style={[rs.dot, { backgroundColor: status?.device_online ? t.accent : t.danger }]} />
      <Text style={[rs.text, { flexShrink: 1 }]} numberOfLines={1}>
        {status?.device_online ? 'Tracker ready' : status ? 'Tracker not connected' : 'No connection'}
        {recording ? ' · recording' : ''}
        {h?.rssi != null ? ` · ${h.rssi} dBm` : ''}
        {h?.vbat != null ? ` · ${h.vbat.toFixed(2)} V` : ''}
        {h?.reset === 'brownout' ? <Text style={{ color: t.danger }}> · brownout</Text> : null}
      </Text>
    </View>
  )
}
