import { Text } from 'react-native'
import type { RpeSet } from '../../lib/metrics'
import { theme as t } from '../../lib/theme'
import { rpeCurves } from '../../lib/trends'
import { CurveChart } from '../charts'
import { Card, CardTitle } from '../ui'

// Bar speed against effort: the typical curve dashed, the lifter's own solid, and the reps behind it.
export function RpeCurveCard({ sets, exercise }: { sets: RpeSet[]; exercise: string }) {
  const { pts, own, start, lo, curve } = rpeCurves(sets, exercise)
  return (
    <Card style={{ gap: 8 }}>
      <CardTitle>Bar speed vs effort (RPE)</CardTitle>
      {start ? (
        <>
          <CurveChart
            x={[lo, 10]}
            points={pts}
            curves={[
              { points: curve(start), color: t.textMuted, dashed: true },
              ...(own && pts.length ? [{ points: curve(own), color: t.accent }] : []),
            ]}
          />
          <Text style={{ color: t.textMuted }}>{pts.length ? 'Dashed: typical. Solid: you.' : 'Dashed: typical.'}</Text>
        </>
      ) : (
        <Text style={{ color: t.textMuted }}>No {exercise} sets with RPE yet</Text>
      )}
    </Card>
  )
}
