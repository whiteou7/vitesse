import { Pressable, Text, View } from 'react-native'
import type { SetFull } from '../../services/api'
import { fmt } from '../../lib/format'
import { theme as t } from '../../lib/theme'
import { Card } from '../ui'

const cell = { color: t.text, fontFamily: t.mono, fontSize: 13, flex: 1 } as const
const head = { color: t.textMuted, fontSize: 11, fontWeight: '600', textTransform: 'uppercase', flex: 1 } as const
const strike = { textDecorationLine: 'line-through' } as const

// One row per rep. Tap seeks the video to the rep, long press excludes or includes it.
export const RepTable = ({ set, top, onSeek, onToggle }: { set: SetFull; top: number; onSeek: (start: number) => void; onToggle: (i: number) => void }) => (
  <Card style={{ padding: 0 }}>
    <View style={{ flexDirection: 'row', padding: 12 }}>
      {['#', 'Avg', 'Peak', 'ROM cm', 'Time s', 'Drop %'].map((h) => <Text key={h} style={head}>{h}</Text>)}
    </View>
    {set.reps.length === 0 && <Text style={{ color: t.textMuted, padding: 12 }}>No reps found in this set.</Text>}
    {set.reps.map((r, i) => {
      const out = !!set.excluded?.includes(i)
      return (
        <Pressable
          key={i}
          accessibilityHint="Tap to seek, long press to exclude or include"
          onPress={() => onSeek(r.start)}
          onLongPress={() => onToggle(i)}
          style={{ flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: 12, borderTopWidth: 1, borderTopColor: t.border, opacity: r.partial || out ? 0.5 : 1 }}
        >
          <Text style={[cell, out && strike]}>{i + 1}</Text>
          <Text style={[cell, { color: t.accent }, out && strike]}>{fmt(r.mean_velocity)}</Text>
          <Text style={[cell, out && strike]}>{fmt(r.peak_velocity)}</Text>
          <Text style={[cell, out && strike]}>
            {fmt(r.rom * 100, 0)}
            {r.partial ? ' short' : ''}
          </Text>
          <Text style={[cell, { color: t.textMuted }]}>{fmt(r.end - r.start, 1)}</Text>
          <Text style={[cell, { color: t.textMuted }]}>{top > 0 ? fmt(((top - r.mean_velocity) / top) * 100, 0) : '-'}</Text>
        </Pressable>
      )
    })}
  </Card>
)
