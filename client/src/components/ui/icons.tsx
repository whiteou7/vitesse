import Svg, { Circle, Line, Path, Rect } from 'react-native-svg'
import { theme as t } from '../../lib/theme'

// Small line icons for the Record screen's buttons.

// A phone as it should be held: upright, or turned with its top to the left or right.
export function PhoneIcon({ hold, size = 24, color = t.text }: { hold: 'portrait' | 'left' | 'right'; size?: number; color?: string }) {
  const turn = hold === 'left' ? -90 : hold === 'right' ? 90 : 0
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" style={{ transform: [{ rotate: `${turn}deg` }] }}>
      <Rect x={6.5} y={2.5} width={11} height={19} rx={2} stroke={color} strokeWidth={1.8} fill="none" />
      <Line x1={10.5} y1={5.5} x2={13.5} y2={5.5} stroke={color} strokeWidth={1.8} strokeLinecap="round" />
    </Svg>
  )
}

export function CameraIcon({ off, size = 24, color = t.text }: { off: boolean; size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M3 8.5a2 2 0 0 1 2-2h2.2l1.5-2h6.6l1.5 2H19a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" stroke={color} strokeWidth={1.8} fill="none" strokeLinejoin="round" />
      <Circle cx={12} cy={13} r={3.6} stroke={color} strokeWidth={1.8} fill="none" />
      {off && <Line x1={3} y1={3} x2={21} y2={21} stroke={t.danger} strokeWidth={2.2} strokeLinecap="round" />}
    </Svg>
  )
}
