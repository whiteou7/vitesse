import { useState } from 'react'
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { mainLifts, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Chip } from './Chip'

// Main lift chips in one scrolling row, then a chip that opens the lift's variations in a modal.
// variation '' is the main lift itself. With `all`, an "All" chip comes first and picks lift ''.
export function LiftPicker({ lift, variation, onChange, extra = [], all = false }: {
  lift: string
  variation: string
  onChange: (lift: string, variation: string) => void
  extra?: string[] // more lifts to offer, e.g. ones only found in old sets
  all?: boolean
}) {
  const settings = useSettings()
  const [open, setOpen] = useState(false)
  const lifts = [...new Set([...mainLifts(settings), ...extra])]
  const options = ['', ...(settings.variations[lift] ?? []).map((v) => v.name)]
  return (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8 }}>
        {all && <Chip label="All" selected={!lift} onPress={() => onChange('', '')} />}
        {lifts.map((l) => (
          <Chip key={l} label={l} selected={lift === l} onPress={() => onChange(l, '')} />
        ))}
        {!!lift &&
          (Platform.OS === 'web' ? (
            // The browser's own list (the picker wheel on iPhone), laid invisibly over the chip.
            <View>
              <Chip label={`${variation || 'Variation'} ▾`} selected={!!variation} onPress={() => {}} />
              <select
                aria-label={`${lift} variation`}
                value={variation}
                onChange={(e) => onChange(lift, e.target.value)}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', opacity: 0, cursor: 'pointer', fontSize: 16 }}
              >
                {options.map((name) => <option key={name || '-'} value={name}>{name || `${lift} (no variation)`}</option>)}
              </select>
            </View>
          ) : (
            <Chip label={`${variation || 'Variation'} ▾`} selected={!!variation} onPress={() => setOpen(true)} />
          ))}
      </ScrollView>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close">
          <Pressable style={s.sheet} onPress={() => {}}>
            <Text style={s.title}>{lift} variations</Text>
            <ScrollView style={{ maxHeight: 400 }}>
              {options.map((name) => (
                <Pressable
                  key={name || '-'}
                  accessibilityRole="button"
                  accessibilityState={{ selected: variation === name }}
                  onPress={() => (onChange(lift, name), setOpen(false))}
                  style={s.option}
                >
                  <Text style={{ color: variation === name ? t.accent : t.text, fontWeight: variation === name ? '600' : '400', fontSize: 15 }}>
                    {name || `${lift} (no variation)`}
                  </Text>
                </Pressable>
              ))}
              {options.length === 1 && <Text style={[s.option, { color: t.textMuted, paddingVertical: 12 }]}>No variations</Text>}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </>
  )
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'center', padding: 24 },
  sheet: { backgroundColor: t.surface, borderColor: t.border, borderWidth: 1, borderRadius: t.radius, paddingVertical: 8 },
  title: { color: t.textMuted, fontSize: 12, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: 16, paddingVertical: 8 },
  option: { minHeight: 48, justifyContent: 'center', paddingHorizontal: 16, borderTopWidth: 1, borderTopColor: t.border },
})
