import type { ReactNode } from 'react'
import { StyleSheet, Text } from 'react-native'
import { theme as t } from '../../lib/theme'

// Shared text styles: a field or stat label, a card's heading, and the small uppercase heading of a card section.
export const { label, title, heading } = StyleSheet.create({
  label: { color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  title: { color: t.text, fontSize: 16, fontWeight: '600' },
  heading: { color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase' },
})

export const CardTitle = ({ children }: { children: ReactNode }) => <Text style={title}>{children}</Text>
export const Heading = ({ children }: { children: ReactNode }) => <Text style={heading}>{children}</Text>
