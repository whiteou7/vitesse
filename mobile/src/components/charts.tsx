import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import Svg, { Circle, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg'
import type { Point, Rep, Sample } from '../lib/metrics'
import { theme as t } from '../lib/theme'

const PAD = { l: 36, r: 8, t: 8, b: 20 }

// Measures its width, draws y gridlines, hands scalers to the children.
function Frame({ height, x, y, mid = (y[0] + y[1]) / 2, children }: {
  height: number
  x: [number, number]
  y: [number, number]
  mid?: number // the middle gridline
  children: (sx: (v: number) => number, sy: (v: number) => number, w: number) => ReactNode
}) {
  const [w, setW] = useState(0)
  const sx = (v: number) => PAD.l + ((v - x[0]) / (x[1] - x[0] || 1)) * (w - PAD.l - PAD.r)
  const sy = (v: number) => height - PAD.b - ((v - y[0]) / (y[1] - y[0] || 1)) * (height - PAD.t - PAD.b)
  return (
    <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ height }}>
      {w > 0 && (
        <Svg width={w} height={height}>
          {[y[0], mid, y[1]].map((v, i) => (
            <G key={i}>
              <Line x1={PAD.l} x2={w - PAD.r} y1={sy(v)} y2={sy(v)} stroke={t.border} strokeWidth={1} />
              <SvgText x={PAD.l - 4} y={sy(v) + 4} fill={t.textMuted} fontSize={10} textAnchor="end">{v.toFixed(2)}</SvgText>
            </G>
          ))}
          {children(sx, sy, w)}
        </Svg>
      )}
    </View>
  )
}

const range = (vals: number[], pad = 0.05): [number, number] => {
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  return lo === hi ? [lo - 1, hi + 1] : [lo - (hi - lo) * pad, hi + (hi - lo) * pad]
}

// Velocity over time with rep bands (partial and excluded reps dimmed) and an optional playhead (s).
export function TraceChart({ samples, reps = [], excluded = [], playhead, height = 160 }: {
  samples: Sample[]
  reps?: Rep[]
  excluded?: number[]
  playhead?: number
  height?: number
}) {
  if (!samples.length) return null
  return (
    <Frame height={height} x={[samples[0].t, samples[samples.length - 1].t]} y={range([...samples.map((p) => p.v), 0])} mid={0}>
      {(sx, sy) => (
        <>
          {reps.map((r, i) => (
            <Rect
              key={i}
              x={sx(r.start)}
              y={PAD.t}
              width={Math.max(sx(r.end) - sx(r.start), 1)}
              height={height - PAD.t - PAD.b}
              fill={t.accent}
              opacity={excluded.includes(i) ? 0.04 : r.partial ? 0.08 : 0.18}
            />
          ))}
          <Polyline points={samples.map((p) => `${sx(p.t)},${sy(p.v)}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={1.5} />
          {playhead !== undefined && (
            <Line x1={sx(playhead)} x2={sx(playhead)} y1={PAD.t} y2={height - PAD.b} stroke={t.text} strokeWidth={1} />
          )}
        </>
      )}
    </Frame>
  )
}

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
