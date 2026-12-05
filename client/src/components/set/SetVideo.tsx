import { VideoView, type VideoPlayer } from 'expo-video'
import { Pressable, Text, View } from 'react-native'
import { fmt } from '../../lib/format'
import { theme as t } from '../../lib/theme'
import { rs } from '../record/styles'
import { SpeakerIcon } from '../ui'

// The set's video with the bar speed at the playhead, the rep being played and a sound on/off button over it.
// Playback speed is in the player's own controls.
export const SetVideo = ({ player, aspect, velocity, live, sound, onSound }: {
  player: VideoPlayer
  aspect: number
  velocity: number
  live: number
  sound: boolean
  onSound: (on: boolean) => void
}) => (
  <View style={{ aspectRatio: aspect, maxHeight: 420, width: '100%', alignSelf: 'center', backgroundColor: '#000', borderRadius: t.radius, overflow: 'hidden' }}>
    <VideoView player={player} nativeControls contentFit="contain" style={{ flex: 1, minHeight: 0 }} />
    <View pointerEvents="box-none" style={{ position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' }}>
      <Text pointerEvents="none" style={{ color: t.accent, fontFamily: t.mono, fontSize: 28, fontWeight: '700' }}>{fmt(Math.max(velocity, 0))} m/s</Text>
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {live >= 0 && <Text pointerEvents="none" style={{ color: t.text, fontFamily: t.mono, fontSize: 28, fontWeight: '700' }}>#{live + 1}</Text>}
        <Pressable
          accessibilityRole="switch"
          accessibilityState={{ checked: sound }}
          accessibilityLabel={sound ? 'Sound on' : 'Sound off'}
          onPress={() => onSound(!sound)}
          hitSlop={4}
          style={[rs.panel, rs.icon, { width: 40, height: 40 }]}
        >
          <SpeakerIcon off={!sound} size={22} />
        </Pressable>
      </View>
    </View>
  </View>
)
