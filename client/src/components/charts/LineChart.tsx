import { Circle, Polyline, Text as SvgText } from 'react-native-svg'
import type { Point } from '../../lib/metrics'
import { theme as t } from '../../lib/theme'
import { Frame, PAD, range } from './Frame'

// Points joined by a line (x ascending); labels are the texts under the first and last x.
export function LineChart({ points, labels, height = 160 }: { points: Point[]; labels?: [string, string]; height?: number }) {
  if (!points.length) return null
  return (
    <Frame height={height} x={range(points.map((p) => p.x))} y={range(points.map((p) => p.y), 0.15)}>
      {(sx, sy, w) => (
        <>
          <Polyline points={points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={1.5} />
          {points.map((p, i) => <Circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={3} fill={t.accent} />)}
          {labels && <SvgText x={PAD.l} y={height - 4} fill={t.textMuted} fontSize={10}>{labels[0]}</SvgText>}
          {labels && <SvgText x={w - PAD.r} y={height - 4} fill={t.textMuted} fontSize={10} textAnchor="end">{labels[1]}</SvgText>}
        </>
      )}
    </Frame>
  )
}
