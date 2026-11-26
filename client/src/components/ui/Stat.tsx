import { StyleSheet, Text, View } from 'react-native'
import { theme as t } from '../../lib/theme'
import { label } from './text'

export const Stat = ({ label: title, value, unit }: { label: string; value: string | number; unit?: string }) => (
  <View style={{ gap: 2 }}>
    <Text style={label}>{title}</Text>
    <Text style={s.stat}>
      {value}
      {unit ? <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: '500' }}> {unit}</Text> : null}
    </Text>
  </View>
)

const s = StyleSheet.create({
  stat: { color: t.accent, fontFamily: t.mono, fontSize: 22, fontWeight: '600' },
})
