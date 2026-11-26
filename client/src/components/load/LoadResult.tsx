import { Text } from 'react-native'
import { fmt } from '../../lib/format'
import { useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Card, Heading } from '../ui'

const big = { color: t.accent, fontFamily: t.mono, fontSize: 40, fontWeight: '700' } as const

// The e1RM from Have, and the suggested weight rounded to the plates (2.5 kg or 5 lb steps).
export function LoadResult({ filled, e1rm, planned }: { filled: boolean; e1rm: number | null; planned: number | null }) {
  const settings = useSettings()
  const step = settings.units === 'lb' ? 5 : 2.5
  return (
    <Card style={{ gap: 8 }}>
      {e1rm != null && (
        <>
          <Heading>e1RM</Heading>
          <Text style={big}>{fmt(e1rm, 1)} {settings.units}</Text>
        </>
      )}
      {planned != null ? (
        <>
          <Heading>Suggested weight</Heading>
          <Text style={big}>
            {fmt(Math.round(planned / step) * step, step % 1 ? 1 : 0)} {settings.units}
          </Text>
          <Text style={{ color: t.textMuted }}>Exact {fmt(planned, 1)} {settings.units}</Text>
        </>
      ) : (
        (filled || e1rm == null) && (
          <Text style={{ color: filled ? t.danger : t.textMuted }}>
            {filled ? 'Reps 1 to 30, RPE felt 1 to 10, target RPE 5 to 10' : '-'}
          </Text>
        )
      )}
    </Card>
  )
}
