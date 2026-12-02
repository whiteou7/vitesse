import { Platform, Text, View } from 'react-native'
import { theme as t } from '../../lib/theme'
import { Button, Card, CardTitle } from '../ui'

export type Layout = 'panel' | 'box' | 'none' // none: save the video as recorded, no render

// Makes the video with the speed drawn on it, plays it, and saves or shares it.
export function OverlayVideoCard({ failed, running, hasRender, layout, onLayout, rendered, onToggleRendered, busy, onRender, onGallery, onShare }: {
  failed: boolean
  running: boolean
  hasRender: boolean
  layout: Layout
  onLayout: (l: Layout) => void
  rendered: boolean
  onToggleRendered: () => void
  busy: string
  onRender: () => void
  onGallery: () => void
  onShare: () => void
}) {
  return (
    <Card style={{ gap: 12 }}>
      <CardTitle>Render overlay video</CardTitle>
      {failed && <Text style={{ color: t.danger }}>Render the video failed. Try again.</Text>}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title="Side panel" variant={layout === 'panel' ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => onLayout('panel')} />
        <Button title="Corner box" variant={layout === 'box' ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => onLayout('box')} />
        <Button title="No overlay" variant={layout === 'none' ? 'primary' : 'secondary'} style={{ flex: 1 }} onPress={() => onLayout('none')} />
      </View>
      {layout !== 'none' && <Button title={running ? 'Render video...' : hasRender ? 'Render again' : 'Render overlay video'} busy={running || busy === 'render'} onPress={onRender} />}
      {(layout === 'none' || (hasRender && !running)) && (
        <>
          {layout !== 'none' && <Button title={rendered ? 'Play original' : 'Play overlay video'} variant="secondary" onPress={onToggleRendered} />}
          {Platform.OS === 'web' ? (
            <Button title="Save or share" variant="secondary" busy={busy === 'gallery'} onPress={onGallery} /> // one share sheet does both in a browser
          ) : (
            <>
              <Button title="Save to gallery" variant="secondary" busy={busy === 'gallery'} onPress={onGallery} />
              <Button title="Share" variant="secondary" busy={busy === 'share'} onPress={onShare} />
            </>
          )}
        </>
      )}
    </Card>
  )
}
