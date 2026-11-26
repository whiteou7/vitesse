import { Circle, Polyline, Text as SvgText } from 'react-native-svg'
import type { Point } from '../../lib/metrics'
import { theme as t } from '../../lib/theme'
import { Frame, range } from './Frame'

// Curves as lines (dashed optional) and points as dots over an x range, with a label under each whole x.
export function CurveChart({ points, curves, x, height = 200 }: {
  points: Point[]
  curves: { points: Point[]; color: string; dashed?: boolean }[]
  x: [number, number]
  height?: number
}) {
  const ys = [...points, ...curves.flatMap((c) => c.points)].map((p) => p.y)
  if (!ys.length) return null
  const ticks = Array.from({ length: Math.floor(x[1]) - Math.ceil(x[0]) + 1 }, (_, i) => Math.ceil(x[0]) + i)
  return (
    <Frame height={height} x={x} y={range(ys, 0.1)}>
      {(sx, sy) => (
        <>
          {curves.map((c, i) => (
            <Polyline
              key={i}
              points={c.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')}
              fill="none"
              stroke={c.color}
              strokeWidth={1.5}
              strokeDasharray={c.dashed ? '5 4' : undefined}
            />
          ))}
          {points.map((p, i) => <Circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={3.5} fill={t.accent} opacity={0.8} />)}
          {ticks.map((v) => <SvgText key={v} x={sx(v)} y={height - 4} fill={t.textMuted} fontSize={10} textAnchor="middle">{v}</SvgText>)}
        </>
      )}
    </Frame>
  )
}
