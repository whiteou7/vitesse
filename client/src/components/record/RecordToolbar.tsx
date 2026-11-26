import { Pressable, View } from 'react-native'
import { useSettings, type Hold } from '../../lib/settings'
import { CameraIcon, InfoButton, PhoneIcon } from '../ui'
import { rs } from './styles'

// The way to hold the phone next.
const NEXT_HOLD: Record<Hold, Hold> = { portrait: 'left', left: 'right', right: 'portrait' }
const HOLD_NAME: Record<Hold, string> = { portrait: 'Portrait', left: 'Landscape, top to the left', right: 'Landscape, top to the right' }

// The icon row at the top of the Record screen: how to hold the phone, camera on or off, and the info button.
export function RecordToolbar({ recording }: { recording: boolean }) {
  const settings = useSettings()
  return (
    <View style={[rs.row, { flexWrap: 'nowrap' }]}>
      {!recording && settings.camera && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Video: ${HOLD_NAME[settings.hold]}`}
          accessibilityHint="Changes how you hold the phone to film"
          onPress={() => settings.update({ hold: NEXT_HOLD[settings.hold] })}
          style={[rs.panel, rs.icon]}
        >
          <PhoneIcon hold={settings.hold} />
        </Pressable>
      )}
      {!recording && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={settings.camera ? 'Camera on' : 'Camera off'}
          accessibilityHint="Turns the app's camera on or off"
          onPress={() => settings.update({ camera: !settings.camera })}
          style={[rs.panel, rs.icon]}
        >
          <CameraIcon off={!settings.camera} />
        </Pressable>
      )}
      <InfoButton topic="record" />
    </View>
  )
}
