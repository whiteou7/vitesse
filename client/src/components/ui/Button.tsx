import { ActivityIndicator, Pressable, StyleSheet, Text, type ViewStyle } from 'react-native'
import { theme as t } from '../../lib/theme'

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

const s = StyleSheet.create({
  btn: { minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: t.radius },
  btnText: { color: t.accentText, fontSize: 14, fontWeight: '600' },
})
