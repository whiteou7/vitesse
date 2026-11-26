import { Pressable, StyleSheet, Text } from 'react-native'
import { theme as t } from '../../lib/theme'

export const Chip = ({ label, selected, onPress }: { label: string; selected?: boolean; onPress: () => void }) => (
  <Pressable
    accessibilityRole="button"
    accessibilityState={{ selected: !!selected }}
    onPress={onPress}
    style={[s.chip, selected && { backgroundColor: t.accent, borderColor: t.accent }]}
  >
    <Text style={{ color: selected ? t.accentText : t.text, fontWeight: '600' }}>{label}</Text>
  </Pressable>
)

// The on/off chip for whether a set (or a variation's sets) trains the lift's constants.
export const LearningChip = ({ on, onPress }: { on: boolean; onPress: () => void }) => (
  <Chip label={on ? 'Learning on' : 'Learning off'} selected={on} onPress={onPress} />
)

const s = StyleSheet.create({
  chip: { minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border, borderRadius: t.radius },
})
