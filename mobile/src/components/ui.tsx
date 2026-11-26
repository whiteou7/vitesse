import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native'
import { useState, type ReactNode } from 'react'
import { HELP, type HelpTopic } from '../lib/help'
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
      <Text style={s.label}>{label}</Text>
      <TextInput accessibilityLabel={label} placeholderTextColor={t.textMuted} {...input} {...web} style={s.input} />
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

// Round "i" button that opens the screen's instructions.
export function InfoButton({ topic, style }: { topic: HelpTopic; style?: ViewStyle }) {
  const [open, setOpen] = useState(false)
  const help = HELP[topic]
  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`How to use: ${help.title}`}
        hitSlop={8}
        onPress={() => setOpen(true)}
        style={[s.info, style]}
      >
        <Text style={s.infoText}>i</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)} supportedOrientations={['portrait', 'landscape']}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable style={s.sheet} onPress={() => {}}>
            <Text style={s.sheetTitle}>{help.title}</Text>
            <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 14 }}>
              {help.items.map((i) => (
                <View key={i.heading} style={{ gap: 4 }}>
                  <Text style={{ color: t.text, fontWeight: '600', fontSize: 15 }}>{i.heading}</Text>
                  <Text style={{ color: t.textMuted, fontSize: 14, lineHeight: 20 }}>{i.text}</Text>
                </View>
              ))}
            </ScrollView>
            <Button title="Got it" onPress={() => setOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

const s = StyleSheet.create({
  info: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: t.textMuted, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(13,14,17,0.6)' },
  infoText: { color: t.text, fontSize: 16, fontWeight: '700', fontStyle: 'italic', fontFamily: 'serif' },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  sheet: { maxHeight: '85%', backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: t.radius, padding: 20, gap: 16 },
  sheetTitle: { color: t.text, fontSize: 18, fontWeight: '700' },
  card: { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: t.radius, padding: 16 },
  btn: { minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: 'transparent', borderRadius: t.radius },
  btnText: { color: t.accentText, fontSize: 14, fontWeight: '600' },
  chip: { minHeight: 48, paddingHorizontal: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: t.border, borderRadius: t.radius },
  label: { color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4 },
  input: { minHeight: 48, paddingHorizontal: 12, borderWidth: 1, borderColor: t.border, borderRadius: t.radius, backgroundColor: t.bg, color: t.text, fontSize: 15 },
  stat: { color: t.accent, fontFamily: t.mono, fontSize: 22, fontWeight: '600' },
})
