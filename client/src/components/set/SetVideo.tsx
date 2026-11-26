import { VideoView, type VideoPlayer } from 'expo-video'
import { Text, View } from 'react-native'
import { fmt } from '../../lib/format'
import { theme as t } from '../../lib/theme'

// The set's video with the bar speed at the playhead and the rep being played over it.
export const SetVideo = ({ player, aspect, velocity, live }: { player: VideoPlayer; aspect: number; velocity: number; live: number }) => (
  <View style={{ aspectRatio: aspect, maxHeight: 420, width: '100%', alignSelf: 'center', backgroundColor: '#000', borderRadius: t.radius, overflow: 'hidden' }}>
    <VideoView player={player} nativeControls contentFit="contain" style={{ flex: 1 }} />
    <View pointerEvents="none" style={{ position: 'absolute', top: 8, left: 8, right: 8, flexDirection: 'row', justifyContent: 'space-between' }}>
      <Text style={{ color: t.accent, fontFamily: t.mono, fontSize: 28, fontWeight: '700' }}>{fmt(Math.max(velocity, 0))} m/s</Text>
      {live >= 0 && <Text style={{ color: t.text, fontFamily: t.mono, fontSize: 28, fontWeight: '700' }}>#{live + 1}</Text>}
    </View>
  </View>
)
