import { Text } from 'react-native'
import { theme as t } from '../../lib/theme'
import { Button } from './Button'
import { Card } from './Card'

export const ErrorCard = ({ message, onRetry }: { message: string; onRetry?: () => void }) => (
  <Card style={{ borderColor: 'rgba(207,122,122,0.3)', backgroundColor: t.dangerBg, gap: 12 }}>
    <Text style={{ color: t.danger, fontSize: 14 }}>{message}</Text>
    {onRetry && <Button title="Retry" variant="secondary" onPress={onRetry} />}
  </Card>
)
