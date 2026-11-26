import { useEvent } from 'expo'
import { useVideoPlayer, type TimeUpdateEventPayload } from 'expo-video'

// A player for the set's video and where it is in sample time. sample time + shift = time in the video.
export function useSetPlayer(source: string | null, shift: number) {
  const player = useVideoPlayer(source, (p) => {
    p.timeUpdateEventInterval = 0.1
  })
  const time = useEvent(player, 'timeUpdate', { currentTime: 0 } as TimeUpdateEventPayload).currentTime
  const seek = (start: number) => {
    player.currentTime = Math.max(start + shift, 0)
    player.play()
  }
  return { player, sampleTime: time - shift, seek }
}
