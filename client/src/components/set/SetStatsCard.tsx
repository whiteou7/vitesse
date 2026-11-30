import { Text, View } from 'react-native'
import type { SetFull } from '../../services/api'
import { fmt } from '../../lib/format'
import { lossPct, meanOf, rpeText, type Rep, type Sample } from '../../lib/metrics'
import { showLoad, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { TraceChart } from '../charts'
import { Card, Stat } from '../ui'

const when = (s: number) => new Date(s * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })

// The set's numbers (reps, speeds, drop, estimates) and its speed trace.
export function SetStatsCard({ set, reps, top, est, rm, trace, playhead, onSeek }: {
  set: SetFull
  reps: Rep[] // the full reps that count
  top: number
  est: { rpe: number; band: number } | null
  rm?: number
  trace: Sample[]
  playhead?: number
  onSeek?: (t: number) => void // a tap on the graph moves the video to that time
}) {
  const settings = useSettings()
  return (
    <Card style={{ gap: 12 }}>
      <Text style={{ color: t.textMuted, fontFamily: t.mono }}>Recorded {when(set.start)}</Text>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Stat label="Reps" value={reps.length} />
        <Stat label="Fastest" value={fmt(top)} unit="m/s" />
        <Stat label="Avg" value={fmt(meanOf(reps))} unit="m/s" />
        <Stat label="Drop %" value={fmt(lossPct(reps), 0)} />
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Stat label="Est. RPE" value={rpeText(est)} />
        <Stat label="Est. 1RM" value={rm == null ? '-' : fmt(showLoad(settings, rm), 1)} unit={rm == null ? undefined : settings.units} />
      </View>
      <TraceChart samples={trace} reps={set.reps} excluded={set.excluded} playhead={playhead} onSeek={onSeek} />
    </Card>
  )
}
