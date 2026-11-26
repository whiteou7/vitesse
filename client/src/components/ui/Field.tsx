import { Platform, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native'
import { theme as t } from '../../lib/theme'
import { label } from './text'

export function Field({ label: title, style, ...input }: { label: string; style?: ViewStyle } & TextInputProps) {
  // The web's TextInput has no onEndEditing, so leaving the field (blur) stands in for it there.
  const { onEndEditing, onBlur } = input
  const web: Partial<TextInputProps> =
    Platform.OS === 'web' && onEndEditing
      ? {
          onBlur: (e) => {
            onBlur?.(e)
            const text = (e.target as unknown as { value?: string })?.value ?? ''
            onEndEditing({ ...e, nativeEvent: { ...e.nativeEvent, text } } as unknown as Parameters<typeof onEndEditing>[0])
          },
        }
      : {}
  return (
    <View style={[{ gap: 4 }, style]}>
      <Text style={label}>{title}</Text>
      <TextInput accessibilityLabel={title} placeholderTextColor={t.textMuted} {...input} {...web} style={s.input} />
    </View>
  )
}

const s = StyleSheet.create({
  input: { minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: t.border, borderRadius: t.radius, backgroundColor: t.bg, color: t.text, fontSize: 15 },
})
