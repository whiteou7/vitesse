import { useState } from 'react'
import { Modal, Pressable, ScrollView, StyleSheet, Text, View, type ViewStyle } from 'react-native'
import { HELP, type HelpTopic } from '../../lib/help'
import { theme as t } from '../../lib/theme'
import { Button } from './Button'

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
})
