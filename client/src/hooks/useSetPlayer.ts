import { useEvent } from 'expo'
import { useVideoPlayer, type TimeUpdateEventPayload } from 'expo-video'
import { useEffect, useState } from 'react'

// A player for the set's video and where it is in sample time. sample time + shift = time in the video.
// muted is applied to the player, including a new one made for a new source.
export function useSetPlayer(source: string | null, shift: number, muted: boolean) {
  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 0.1
  })
  const played = useEvent(player, 'timeUpdate', { currentTime: 0 } as TimeUpdateEventPayload).currentTime
  // A paused player sends no time updates, so a seek sets the time itself.
  const [time, setTime] = useState(0)
  useEffect(() => setTime(played), [played])
  useEffect(() => {
    player.muted = muted
  }, [player, muted])
  // To sample time `start`; play: start playing from there, otherwise keep playing or paused as it was.
  const seek = (start: number, play = true) => {
    const at = Math.max(start + shift, 0)
    player.currentTime = at
    setTime(at)
    if (play) player.play()
  }
  return { player, sampleTime: time - shift, seek }
}
