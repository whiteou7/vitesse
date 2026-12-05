import { useEffect, useState } from 'react'
import { Text, View } from 'react-native'
import { theme as t } from '../../lib/theme'
import { Field } from '../ui'

// Number input that saves only when you finish editing (leave the field or press done), so clearing or
// retyping a digit is not saved or flagged halfway. A value that is not a number in range is put back.
export function NumField({ label, value, min, max, onChange }: {
  label: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  const [text, setText] = useState(String(value))
  const [editing, setEditing] = useState(false)
  const [bad, setBad] = useState(false)
  // A change from elsewhere (e.g. the default rest a lift falls back to) shows when not typing.
  useEffect(() => {
    if (!editing) setText(String(value))
  }, [value, editing])
  const commit = () => {
    setEditing(false)
    const n = Number(text.trim().replace(',', '.'))
    const ok = text.trim() !== '' && Number.isFinite(n) && n >= min && n <= max
    setBad(!ok)
    if (!ok) return setText(String(value))
    setText(String(n))
    if (n !== value) onChange(n)
  }
  return (
    <View style={{ flex: 1 }}>
      <Field
        label={label}
        value={text}
        onFocus={() => setEditing(true)}
        onChangeText={(v) => {
          setEditing(true)
          setBad(false)
          setText(v)
          // Valid values go to the page's draft as typed, so Save gets them while the keyboard is still up.
          const n = Number(v.trim().replace(',', '.'))
          if (v.trim() !== '' && Number.isFinite(n) && n >= min && n <= max && n !== value) onChange(n)
        }}
        onEndEditing={commit}
        keyboardType="numbers-and-punctuation"
        returnKeyType="done"
      />
      {bad && <Text style={{ color: t.danger, fontSize: 12 }}>Enter a number from {min} to {max}</Text>}
    </View>
  )
}
