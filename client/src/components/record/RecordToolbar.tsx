import { Pressable, View } from 'react-native'
import { useSettings, type Hold } from '../../lib/settings'
import { autoSave } from '../../services/gallery'
import { CameraIcon, FileIcon, InfoButton, PhoneIcon } from '../ui'
import { rs } from './styles'

// The way to hold the phone next.
const NEXT_HOLD: Record<Hold, Hold> = { portrait: 'left', left: 'right', right: 'portrait' }
const HOLD_NAME: Record<Hold, string> = { portrait: 'Portrait', left: 'Landscape, top to the left', right: 'Landscape, top to the right' }

// The icon row at the top of the Record screen: how to hold the phone, whether the next set's original video is
// saved to the gallery, camera on or off, and the info button.
export function RecordToolbar({ recording, keepOriginal, onKeepOriginal }: { recording: boolean; keepOriginal: boolean; onKeepOriginal: (on: boolean) => void }) {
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
      {!recording && settings.camera && autoSave && ( // a browser can't save by itself; the set page has a Save video to Photos button
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: keepOriginal }}
          accessibilityLabel={keepOriginal ? 'Save original video: on' : 'Save original video: off'}
          accessibilityHint="Saves the next set's original video to the gallery, or not"
          onPress={() => onKeepOriginal(!keepOriginal)}
          style={[rs.panel, rs.icon]}
        >
          <FileIcon off={!keepOriginal} />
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
