import { Platform, Text, View } from 'react-native'
import { useSettings, VIDEO_BITRATES, VIDEO_QUALITIES } from '../../lib/settings'
import { theme as t } from '../../lib/theme'
import { Card, CardTitle, Chip } from '../ui'

// Video resolution and bitrate, and (in the app) whether the original of each video is saved to the gallery by default.
export function RecordingCard() {
  const s = useSettings()
  return (
    <Card style={{ gap: 12 }}>
      <CardTitle>Recording quality</CardTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {VIDEO_QUALITIES.filter((q) => Platform.OS !== 'web' || q.value !== '2160p').map((q) => <Chip key={q.value} label={q.label} selected={s.videoQuality === q.value} onPress={() => s.update({ videoQuality: q.value })} />)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {VIDEO_BITRATES.map((b) => <Chip key={b} label={`${b} Mbps`} selected={s.videoBitrate === b} onPress={() => s.update({ videoBitrate: b })} />)}
      </View>
      {Platform.OS !== 'web' && ( // a browser can't save by itself; the set page has a Save video to Photos button
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text style={{ color: t.text, flex: 1 }}>Save original video</Text>
        <Chip label={s.saveToGallery ? 'On' : 'Off'} selected={s.saveToGallery} onPress={() => s.update({ saveToGallery: !s.saveToGallery })} />
      </View>
      )}
    </Card>
  )
}
