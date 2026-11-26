import { useState } from 'react'
import { Text, View } from 'react-native'
import { theme as t } from '../../lib/theme'
import { Field } from '../ui'

// Number input that keeps the previous value when the text is not a number.
export function NumField({ label, value, min, max, onChange }: {
  label: string
  value: number
  min: number
  max: number
  onChange: (n: number) => void
}) {
  const [text, setText] = useState(String(value))
  const [bad, setBad] = useState(false)
  const edit = (v: string) => {
    setText(v)
    const n = Number(v.trim().replace(',', '.'))
    const ok = v.trim() !== '' && Number.isFinite(n) && n >= min && n <= max
    setBad(!ok)
    if (ok) onChange(n)
  }
  return (
    <View style={{ flex: 1 }}>
      <Field label={label} value={text} onChangeText={edit} onBlur={() => { setText(String(value)); setBad(false) }} keyboardType="numbers-and-punctuation" style={bad ? { opacity: 0.7 } : undefined} />
      {bad && <Text style={{ color: t.danger, fontSize: 12 }}>Enter a number from {min} to {max}</Text>}
    </View>
  )
}
