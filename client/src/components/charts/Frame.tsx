import { useState, type ReactNode } from 'react'
import { View } from 'react-native'
import Svg, { ClipPath, Defs, G, Line, Rect, Text as SvgText } from 'react-native-svg'
import { theme as t } from '../../lib/theme'

export const PAD = { l: 36, r: 8, t: 8, b: 20 }

// Measures its width, draws y gridlines, hands scalers to the children.
export function Frame({ height, x, y, mid = (y[0] + y[1]) / 2, children }: {
  height: number
  x: [number, number]
  y: [number, number]
  mid?: number // the middle gridline
  children: (sx: (v: number) => number, sy: (v: number) => number, w: number) => ReactNode
}) {
  const [w, setW] = useState(0)
  // Children are clipped to the plot area, so a zoomed-in line stays off the axis labels.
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
          <Defs>
            <ClipPath id="plot">
              <Rect x={PAD.l} y={0} width={Math.max(w - PAD.l - PAD.r, 0)} height={height} />
            </ClipPath>
          </Defs>
          <G clipPath="url(#plot)">{children(sx, sy, w)}</G>
        </Svg>
      )}
    </View>
  )
}

export const range = (vals: number[], pad = 0.05): [number, number] => {
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  return lo === hi ? [lo - 1, hi + 1] : [lo - (hi - lo) * pad, hi + (hi - lo) * pad]
}
