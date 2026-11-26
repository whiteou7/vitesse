import type { ReactNode } from 'react'
import { StyleSheet, View, type ViewStyle } from 'react-native'
import { theme as t } from '../../lib/theme'

export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => (
  <View style={[s.card, style]}>{children}</View>
)

const s = StyleSheet.create({
  card: { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: t.radius, padding: 16 },
})
