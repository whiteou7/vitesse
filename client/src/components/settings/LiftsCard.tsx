import { useState } from 'react'
import { View } from 'react-native'
import { nameError } from '../../lib/names'
import { mainLifts, useSettings } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Button, Card, CardTitle, ErrorText, Field } from '../ui'
import { LiftVariations } from './LiftVariations'

// Every main lift with its variations, and a field to add a main lift.
export function LiftsCard() {
  const s = useSettings()
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const lifts = mainLifts(s)
  const taken = [...lifts, ...Object.values(s.variations).flat().map((v) => v.name)]
  const add = () => {
    const n = name.trim()
    const e = nameError(n, taken)
    setError(e)
    if (e) return
    s.update({ customExercises: [...s.customExercises, n] })
    setName('')
  }
  return (
    <Card style={{ gap: 12 }}>
      <CardTitle>Lifts and variations</CardTitle>
      {lifts.map((l) => <LiftVariations key={l} lift={l} taken={taken} />)}
      <View style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderTopColor: t.border }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8 }}>
          <Field style={{ flex: 1 }} label="Add main lift" value={name} onChangeText={(v) => (setName(v), setError(''))} maxLength={40} returnKeyType="done" onSubmitEditing={add} />
          <Button title="Add" variant="secondary" onPress={add} />
        </View>
        <ErrorText message={error} />
      </View>
    </Card>
  )
}
