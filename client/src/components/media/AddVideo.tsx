import { File } from 'expo-file-system'
import * as Gallery from 'expo-media-library/legacy'
import { useState } from 'react'
import { Pressable, Text, View } from 'react-native'
import { clockSkew, getStatus, type SetFull } from '../../services/api'
import { placeVideo, repSpan } from '../../lib/metrics'
import { theme as t } from '../../lib/theme'
import { fmt } from '../../lib/format'
import { Button, Card } from '../ui'

// "Add video from gallery" on the set page: a video filmed with the phone's own camera. AddVideo.web.tsx is the
// browser version (a file picker). onAttach gets the video's uri and where it starts in server time (null: unknown).
export type AddVideoProps = {
  set: SetFull
  busy: boolean
  onAttach: (uri: string, start: number | null, note: string) => void
  onError: (e: unknown) => void
}

const when = (s: number) => new Date(s * 1000).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' })
const clock = (d: number) => `${Math.floor(Math.round(d) / 60)}:${String(Math.round(d) % 60).padStart(2, '0')}`
const megabytes = (uri: string) => {
  try {
    return (new File(uri).size ?? 0) / 1e6
  } catch {
    return 0
  }
}

export function AddVideo({ set, busy, onAttach, onError }: AddVideoProps) {
  const [videos, setVideos] = useState<Gallery.Asset[] | null>(null) // gallery list, open while not null
  const [browsing, setBrowsing] = useState(false)
  // Your own recording: recent gallery videos, the ones covering this set first (then newest).
  const browse = async () => {
    setBrowsing(true)
    try {
      await getStatus().catch(() => {}) // measures how far the phone's clock is from the server's
      if (!(await Gallery.requestPermissionsAsync(false, ['video'])).granted) throw new Error('Gallery permission denied')
      const page = await Gallery.getAssetsAsync({ mediaType: Gallery.MediaType.video, sortBy: [[Gallery.SortBy.creationTime, false]], first: 30 })
      setVideos(page.assets)
    } catch (e) {
      onError(e)
    }
    setBrowsing(false)
  }
  const span = repSpan(set)
  const picks = (videos ?? [])
    .map((a) => ({ a, at: placeVideo(a.creationTime / 1000 + clockSkew(), a.duration, ...span), edited: a.modificationTime / 1000 - a.creationTime / 1000 > a.duration + 60 }))
    .sort((x, y) => +(y.at.covered > 0) - +(x.at.covered > 0))
  return (
    <>
      <Button title={videos ? 'Close gallery' : 'Add video from gallery'} variant="secondary" busy={browsing || busy} onPress={videos ? () => setVideos(null) : browse} />
      {videos && (
        <Card style={{ padding: 0 }}>
          {picks.length === 0 && <Text style={{ color: t.textMuted, padding: 12 }}>No videos in your gallery.</Text>}
          {picks.map(({ a, at, edited }, i) => {
            const mb = megabytes(a.uri)
            return (
              <Pressable
                key={a.id}
                accessibilityRole="button"
                onPress={() => {
                  setVideos(null)
                  onAttach(a.uri, at.start, '')
                }}
                style={{ minHeight: 48, paddingHorizontal: 12, paddingVertical: 8, gap: 2, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}
              >
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Text style={{ color: t.text, fontFamily: t.mono }}>{when(at.start)} · {clock(a.duration)}</Text>
                  {at.covered > 0 && <Text style={{ color: t.accent, fontSize: 12, fontWeight: '600' }}>Matches this set</Text>}
                </View>
                <Text style={{ color: edited ? t.danger : t.textMuted, fontSize: 12 }}>
                  {a.filename} · {fmt(mb, 0)} MB{edited ? ' · edited copy, the original lines up better' : ''}
                </Text>
              </Pressable>
            )
          })}
        </Card>
      )}
    </>
  )
}
