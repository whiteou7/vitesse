import { Text } from 'react-native'
import { theme as t } from '../../lib/theme'

// A small red line under a field, shown only when there is a message.
export const ErrorText = ({ message }: { message: string }) => (message ? <Text style={{ color: t.danger, fontSize: 12 }}>{message}</Text> : null)
