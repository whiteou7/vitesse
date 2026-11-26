import { Text, View } from 'react-native'
import type { Status } from '../../services/api'
import { fmt } from '../../lib/format'
import { fullReps } from '../../lib/metrics'
import { theme as t } from '../../lib/theme'
import { rs } from './styles'

// The bar's speed right now, the rep count and the last rep's average while a set records.
export function LiveVelocity({ status }: { status: Status | null }) {
  const reps = fullReps({ reps: status?.reps ?? [] })
  const last = reps[reps.length - 1]
  return (
    <View style={rs.panel}>
      <Text style={[rs.big, { color: t.accent }]}>{fmt(Math.max(status?.velocity ?? 0, 0))}</Text>
      <Text style={rs.text}>
        m/s · {reps.length} {reps.length === 1 ? 'rep' : 'reps'} · last rep avg <Text style={{ color: t.accent, fontFamily: t.mono }}>{last ? fmt(last.mean_velocity) : '-'}</Text> m/s
      </Text>
    </View>
  )
}
