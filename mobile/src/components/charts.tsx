import { useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react'
import { PanResponder, Pressable, Text, View, type GestureResponderEvent } from 'react-native'
import Svg, { Circle, ClipPath, Defs, G, Line, Polyline, Rect, Text as SvgText } from 'react-native-svg'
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

const range = (vals: number[], pad = 0.05): [number, number] => {
  const lo = Math.min(...vals)
  const hi = Math.max(...vals)
  return lo === hi ? [lo - 1, hi + 1] : [lo - (hi - lo) * pad, hi + (hi - lo) * pad]
}

const STEPS = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300]
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), hi)

// Velocity over time with rep bands (partial and excluded reps dimmed) and an optional playhead (s).
// Pinch, or the + and - buttons, zoom the time axis; one finger drags along it while zoomed in.
export function TraceChart({ samples, reps = [], excluded = [], playhead, height = 160 }: {
  samples: Sample[]
  reps?: Rep[]
  excluded?: number[]
  playhead?: number
  height?: number
}) {
  const t0 = samples[0]?.t ?? 0
  const t1 = samples[samples.length - 1]?.t ?? 1
  const full = Math.max(t1 - t0, 0.001)
  const minSpan = Math.min(full, Math.max(full / 40, 0.3))
  const [win, setWin] = useState<[number, number]>([t0, t1])
  const winRef = useRef(win)
  winRef.current = win
  const box = useRef({ x: 0, w: 0 }) // the chart's left edge on screen and its width
  const view = useRef<ComponentRef<typeof View>>(null)
  useEffect(() => setWin([t0, t1]), [t0, t1])

  // A window of the given span, kept inside the set.
  const fit = (from: number, span: number): [number, number] => {
    const sp = clamp(span, minSpan, full)
    const a = clamp(from, t0, t1 - sp)
    return [a, a + sp]
  }
  const fitRef = useRef(fit)
  fitRef.current = fit
  const zoom = (factor: number) => {
    const [a, b] = win
    const c = playhead !== undefined && playhead >= a && playhead <= b ? playhead : (a + b) / 2
    const sp = (b - a) / factor
    setWin(fit(c - (c - a) / factor, sp))
  }

  // While playing zoomed in, keep the playhead in view.
  useEffect(() => {
    if (playhead === undefined) return
    const [a, b] = winRef.current
    if (b - a >= full - 1e-6 || (playhead >= a && playhead <= b)) return
    setWin(fit(playhead - (b - a) * 0.2, b - a))
  }, [playhead]) // eslint-disable-line react-hooks/exhaustive-deps

  const pan = useMemo(() => {
    let start: { win: [number, number]; fingers: number; dist: number; at: number } | null = null
    const plotW = () => Math.max(box.current.w - PAD.l - PAD.r, 1)
    const fingers = (e: GestureResponderEvent) => e.nativeEvent.touches
    const begin = (e: GestureResponderEvent) => {
      const ts = fingers(e)
      const w = winRef.current
      if (ts.length >= 2) {
        const mid = (ts[0].pageX + ts[1].pageX) / 2 - box.current.x
        start = { win: w, fingers: 2, dist: Math.max(Math.abs(ts[0].pageX - ts[1].pageX), 24), at: w[0] + ((mid - PAD.l) / plotW()) * (w[1] - w[0]) }
      } else start = { win: w, fingers: 1, dist: 0, at: ts[0]?.pageX ?? 0 }
    }
    const zoomed = () => winRef.current[1] - winRef.current[0] < full - 1e-6
    return PanResponder.create({
      onStartShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
      onMoveShouldSetPanResponderCapture: (e) => e.nativeEvent.touches.length >= 2,
      onMoveShouldSetPanResponder: (e, g) => e.nativeEvent.touches.length >= 2 || (zoomed() && Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        view.current?.measure((_x, _y, w, _h, px) => (box.current = { x: px, w }))
        begin(e)
      },
      onPanResponderMove: (e) => {
        const ts = fingers(e)
        const n = ts.length >= 2 ? 2 : 1
        if (!start || start.fingers !== n) return begin(e) // a finger was added or lifted: start again from here
        const sp = start.win[1] - start.win[0]
        if (n === 2) {
          const dist = Math.max(Math.abs(ts[0].pageX - ts[1].pageX), 24)
          const span = clamp(sp * (start.dist / dist), minSpan, full)
          const mid = (ts[0].pageX + ts[1].pageX) / 2 - box.current.x
          setWin(fitRef.current(start.at - ((mid - PAD.l) / plotW()) * span, span))
        } else {
          const dx = (ts[0]?.pageX ?? start.at) - start.at
          setWin(fitRef.current(start.win[0] - (dx / plotW()) * sp, sp))
        }
      },
      onPanResponderRelease: () => (start = null),
      onPanResponderTerminate: () => (start = null),
    })
  }, [full, minSpan])

  if (!samples.length) return null
  const span = win[1] - win[0]
  const isZoomed = span < full - 1e-6
  // Only the samples in view (plus one either side) are drawn.
  const lo = Math.max(samples.findIndex((p) => p.t >= win[0]) - 1, 0)
  const hiIdx = samples.findIndex((p) => p.t > win[1])
  const shown = samples.slice(lo, hiIdx < 0 ? samples.length : hiIdx + 1)
  const step = STEPS.find((x) => span / x <= 6) ?? STEPS[STEPS.length - 1]
  const ticks: number[] = []
  for (let v = Math.ceil((win[0] - t0) / step) * step; v <= win[1] - t0 + 1e-9; v += step) ticks.push(v)

  return (
    <View style={{ gap: 6 }}>
      <View ref={view} collapsable={false} onLayout={() => view.current?.measure((_x, _y, w, _h, px) => (box.current = { x: px, w }))} {...pan.panHandlers}>
        <Frame height={height} x={win} y={range([...samples.map((p) => p.v), 0])} mid={0}>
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
              <Polyline points={shown.map((p) => `${sx(p.t)},${sy(p.v)}`).join(' ')} fill="none" stroke={t.accent} strokeWidth={1.5} />
              {playhead !== undefined && (
                <Line x1={sx(playhead)} x2={sx(playhead)} y1={PAD.t} y2={height - PAD.b} stroke={t.text} strokeWidth={1} />
              )}
              {ticks.map((v) => (
                <SvgText key={v} x={sx(t0 + v)} y={height - 5} fill={t.textMuted} fontSize={10} textAnchor="middle">{`${+v.toFixed(1)}s`}</SvgText>
              ))}
            </>
          )}
        </Frame>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: t.textMuted, fontSize: 12, flex: 1 }}>{isZoomed ? 'Drag to move along the set' : 'Pinch or tap + to zoom in'}</Text>
        {isZoomed && <ZoomButton label="Reset" onPress={() => setWin([t0, t1])} />}
        <ZoomButton label="−" disabled={!isZoomed} onPress={() => zoom(0.5)} />
        <ZoomButton label="+" disabled={span <= minSpan + 1e-6} onPress={() => zoom(2)} />
      </View>
    </View>
  )
}

const ZoomButton = ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityLabel={label === '+' ? 'Zoom in' : label === '−' ? 'Zoom out' : 'Reset zoom'}
    disabled={disabled}
    onPress={onPress}
    style={{ minWidth: 44, minHeight: 36, paddingHorizontal: 10, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border, borderRadius: t.radius, opacity: disabled ? 0.4 : 1 }}
  >
    <Text style={{ color: t.text, fontSize: label.length > 1 ? 13 : 18, fontWeight: '600' }}>{label}</Text>
  </Pressable>
)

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
