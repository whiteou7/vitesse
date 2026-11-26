import { Text, View } from 'react-native'
import { fmt } from '../../lib/format'
import type { RmSet } from '../../lib/metrics'
import { showLoad, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { rmTrend } from '../../lib/trends'
import { LineChart } from '../charts'
import { Card, CardTitle } from '../ui'

// Estimated 1RM per training day for `shown`, the latest value and how it compares with the days before.
export function RmTrendCard({ sets, exercise, shown }: { sets: RmSet[]; exercise: string; shown: string }) {
  const settings = useSettings()
  const { rmDays, prev, latest, pct } = rmTrend(sets, exercise, shown, (kg) => showLoad(settings, kg))
  return (
    <Card style={{ gap: 8 }}>
      <CardTitle>Estimated max (1RM), {shown} ({settings.units})</CardTitle>
      {rmDays.length ? (
        <>
          <LineChart points={rmDays} labels={[rmDays[0].label, latest.label]} />
          <View>
            <Text style={{ color: t.textMuted, fontSize: 12, textTransform: 'uppercase' }}>Latest</Text>
            <Text style={{ color: t.accent, fontFamily: t.mono, fontSize: 22, fontWeight: '600' }}>
              {fmt(latest.y, 1)} {settings.units}
            </Text>
            {prev.length ? (
              <Text style={{ color: t.textMuted }}>
                {`${pct > 0 ? '+' : ''}${fmt(pct, 1)}% compared with your last ${prev.length} training ${prev.length === 1 ? 'day' : 'days'}`}
              </Text>
            ) : null}
          </View>
        </>
      ) : (
        <Text style={{ color: t.textMuted }}>No {shown} sets with weight yet</Text>
      )}
    </Card>
  )
}
