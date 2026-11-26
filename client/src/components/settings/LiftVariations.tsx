import { useState } from 'react'
import { Text, View } from 'react-native'
import { nameError } from '../../lib/names'
import { EXERCISES, useSettings, type Variation } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Button, CardTitle, ErrorText, Field, LearningChip } from '../ui'

// One main lift's variations: learning on or off for each, remove, and add. A custom lift can be removed.
export function LiftVariations({ lift, taken }: { lift: string; taken: string[] }) {
  const s = useSettings()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const list = s.variations[lift] ?? []
  const save = (next: Variation[]) => s.update({ variations: { ...s.variations, [lift]: next } })
  const add = () => {
    const n = name.trim()
    // A lift added as its own lift (e.g. with the old Record "+ New" button) moves here, keeping its sets.
    const own = s.customExercises.find((x) => x.toLowerCase() === n.toLowerCase())
    if (own && own !== lift && !s.variations[own]?.length) {
      const { [own]: _, ...rest } = s.variations
      s.update({ customExercises: s.customExercises.filter((x) => x !== own), variations: { ...rest, [lift]: [...list, { name: own, learn: true }] } })
      setError('')
      setName('')
      return
    }
    const e = nameError(n, taken)
    setError(e)
    if (e) return
    save([...list, { name: n, learn: true }])
    setName('')
  }
  const custom = !EXERCISES.includes(lift)
  return (
    <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <CardTitle>{lift}</CardTitle>
        {custom && (
          <Button
            title="Remove lift"
            variant="secondary"
            onPress={() => {
              const { [lift]: _, ...rest } = s.variations
              s.update({ customExercises: s.customExercises.filter((x) => x !== lift), variations: rest })
            }}
          />
        )}
      </View>
      {list.length === 0 && <Text style={{ color: t.textMuted }}>No variations.</Text>}
      {list.map((v, i) => (
        <View key={v.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text style={{ color: t.text, flex: 1 }}>{v.name}</Text>
          <LearningChip on={v.learn} onPress={() => save(list.map((x, j) => (j === i ? { ...x, learn: !x.learn } : x)))} />
          <Button title="Remove" variant="secondary" onPress={() => save(list.filter((_, j) => j !== i))} />
        </View>
      ))}
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
        <Field
          style={{ flex: 1 }}
          label={`Add ${lift} variation`}
          value={name}
          onChangeText={(v) => (setName(v), setError(''))}
          maxLength={40}
          returnKeyType="done"
          onSubmitEditing={add}
          placeholder={`e.g. Pause ${lift.toLowerCase()}`}
        />
        <Button title="Add" variant="secondary" onPress={add} />
      </View>
      <ErrorText message={error} />
    </View>
  )
}
