import { Vibration } from 'react-native'

// A browser can't buzz or ring in the background, so the rest timer only buzzes (where the browser can) and beeps
// while the page is open.
const BUZZ = [0, 600, 300, 600, 300, 600] // ms: wait, buzz, pause, ...

// Browsers (iPhone above all) only allow sound after a tap, so the context is made or woken by stopBuzz, which
// runs on every Start tap and when Stop set starts the timer.
let ctx: AudioContext | null = null
function wake() {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') ctx.resume().catch(() => {})
  } catch {} // no Web Audio: buzz only
}

// Beeps in step with BUZZ.
function beep() {
  if (!ctx || ctx.state !== 'running') return
  let at = ctx.currentTime
  BUZZ.forEach((ms, i) => {
    if (i % 2) {
      const osc = ctx!.createOscillator()
      const gain = ctx!.createGain()
      osc.frequency.value = 880
      gain.gain.setValueAtTime(0.3, at)
      gain.gain.setTargetAtTime(0, at + ms / 1000 - 0.05, 0.01) // fades out instead of clicking
      osc.connect(gain).connect(ctx!.destination)
      osc.start(at)
      osc.stop(at + ms / 1000)
    }
    at += ms / 1000
  })
}

export function buzz() {
  Vibration.vibrate(BUZZ)
  beep()
}
export function stopBuzz() {
  Vibration.cancel()
  wake()
}
export const scheduleRestAlert = (_endAt: number) => {}
export const cancelRestAlert = () => {}
