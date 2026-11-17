import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native'
import type { ReactNode } from 'react'
import { theme as t } from '../lib/theme'

export const fmt = (n: number, digits = 2) => n.toFixed(digits)

export const Card = ({ children, style }: { children: ReactNode; style?: ViewStyle }) => (
  <View style={[s.card, style]}>{children}</View>
)

export function Button({ title, onPress, variant = 'primary', disabled, busy, style }: {
  title: string
  onPress: () => void
  variant?: 'primary' | 'secondary' | 'danger'
  disabled?: boolean
  busy?: boolean
  style?: ViewStyle
}) {
  const off = disabled || busy
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      disabled={off}
      onPress={onPress}
      style={[
        s.btn,
        variant === 'primary' && { backgroundColor: t.accent },
        variant === 'danger' && { backgroundColor: t.danger },
        variant === 'secondary' && { borderColor: t.border },
        off && { opacity: 0.45 },
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={variant === 'secondary' ? t.text : t.accentText} />
      ) : (
        <Text style={[s.btnText, variant === 'secondary' && { color: t.text }]}>{title}</Text>
      )}
    </Pressable>
  )
}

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

export function Field({ label, style, ...input }: { label: string; style?: ViewStyle } & TextInputProps) {
  return (
    <View style={[{ gap: 4 }, style]}>
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.textMuted} {...input} style={s.input} />
    </View>
  )
}

export const ErrorCard = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <Card style={{ borderColor: 'rgba(207,122,122,0.3)', backgroundColor: t.dangerBg, gap: 12 }}>
    <Text style={{ color: t.danger, fontSize: 14 }}>{message}</Text>
    {onRetry && <Button title="Retry" variant="secondary" onPress={onRetry} />}
  </Card>
)

export const Stat = ({ label, value, unit }: { label: string; value: string | number; unit?: string }) => (
  <View style={{ gap: 2 }}>
    <Text style={s.label}>{label}</Text>
    <Text style={s.stat}>
      {value}
      {unit ? <Text style={{ color: t.textMuted, fontSize: 13, fontWeight: '500' }}> {unit}</Text> : null}
    </Text>
  </View>
)

const s = StyleSheet.create({
  card: { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: t.radius, padding: 16 },
  btn: { minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: t.radius },
  btnText: { color: t.accentText, fontSize: 14, fontWeight: '600' },
  chip: { minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border, borderRadius: t.radius },
  label: { color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  input: { minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: t.border, borderRadius: t.radius, backgroundColor: t.bg, color: t.text, fontSize: 15 },
  stat: { color: t.accent, fontFamily: t.mono, fontSize: 22, fontWeight: '600' },
})
