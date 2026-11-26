import { useEffect, useState, type ComponentRef, type RefObject } from 'react'
import { Keyboard, Platform, type View } from 'react-native'

// How much of the view the keyboard covers. Android draws edge to edge, so the keyboard covers the bottom of
// the screen unless the content moves up by the overlap. Elsewhere it is always 0.
export function useKeyboardOverlap(root: RefObject<ComponentRef<typeof View> | null>) {
  const [kb, setKb] = useState(0)
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const show = Keyboard.addListener('keyboardDidShow', (e) =>
      root.current?.measureInWindow((_x: number, y: number, _w: number, h: number) => setKb(Math.max(0, y + h - e.endCoordinates.screenY))),
    )
    const hide = Keyboard.addListener('keyboardDidHide', () => setKb(0))
    return () => (show.remove(), hide.remove())
  }, [root])
  return kb
}
