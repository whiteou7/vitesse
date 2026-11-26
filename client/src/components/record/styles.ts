import { StyleSheet } from 'react-native'
import { theme as t } from '../../lib/theme'

// The Record screen's see-through panels over the camera view.
export const rs = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  text: { color: t.text, fontSize: 14 },
  big: { fontFamily: t.mono, fontSize: 72, fontWeight: '700' },
  panel: { backgroundColor: 'rgba(13,14,17,0.8)', borderColor: t.border, borderWidth: 1, borderRadius: t.radius, padding: 12 },
  icon: { width: 48, height: 48, padding: 0, alignItems: 'center', justifyContent: 'center' },
})
