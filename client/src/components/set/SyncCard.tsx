import { Text, View } from 'react-native'
import { theme as t } from '../../lib/theme'
import { Button, Card, Heading } from '../ui'

// Lines the video up with the data in 0.1 s and 1 s steps, and removes the video.
export const SyncCard = ({ offset, onNudge, removing, onRemove }: { offset: number; onNudge: (d: number) => void; removing: boolean; onRemove: () => void }) => (
  <Card style={{ gap: 8 }}>
    <Heading>Sync</Heading>
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Button title="-1" variant="secondary" onPress={() => onNudge(-1)} />
      <Button title="-0.1" variant="secondary" onPress={() => onNudge(-0.1)} />
      <Text style={{ color: t.text, fontFamily: t.mono, flex: 1, textAlign: 'center' }}>{offset.toFixed(1)} s</Text>
      <Button title="+0.1" variant="secondary" onPress={() => onNudge(0.1)} />
      <Button title="+1" variant="secondary" onPress={() => onNudge(1)} />
    </View>
    <Button title="Remove video" variant="secondary" busy={removing} onPress={onRemove} />
  </Card>
)
