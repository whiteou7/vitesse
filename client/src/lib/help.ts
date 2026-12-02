import { Platform } from 'react-native'

// Instructions shown by the info button on each screen.
export type HelpTopic = 'record' | 'timer' | 'load' | 'history' | 'trends' | 'settings' | 'set'
export type Help = { title: string; items: { heading: string; text: string }[] }

export const HELP: Record<HelpTopic, Help> = {
  record: {
    title: 'Recording a set',
    items: [
      { heading: 'Before you start', text: 'Clip the tracker to the bar and switch it on. The dot at the top turns green when the tracker is online.' },
      { heading: 'Tracker line', text: 'While the tracker is online, the top line also shows its WiFi signal in dBm (below -75 is weak) and its battery voltage (about 4.2 V full, 3.3 V empty). Brownout in red means the tracker last restarted because its supply voltage dipped: charge or replace the battery, or check the battery and switch wiring.' },
      { heading: 'Pick the lift', text: 'Choose the lift, and a variation if you use one. Enter the weight on the bar so the app can estimate your max.' },
      { heading: 'Film the set', text: 'Prop the phone up so the whole bar path is in view. To film in landscape, tap the phone button until its icon shows how you will hold the phone: upright, top to the left, or top to the right. The screen stays upright and the saved video comes out the right way up. The video records with sound. While the file button is on, the original video is saved to your gallery when you stop. Tap it to turn that off (it shows a slash) for the next set; it goes back to your setting after each set.' },
      { heading: 'Record and stop', text: 'Tap Record, do your reps, then tap Stop set. Live speed shows while you lift, and the set opens when you stop. The rest timer starts too, unless you turned that off in Settings.' },
      { heading: 'Learning on or off', text: 'With learning on, the set helps personalise your effort (RPE) and max estimates. Turn it off for a bad or unusual set.' },
      { heading: 'Camera off', text: 'Tap the camera button to turn it off (it shows a slash) and film with your phone\'s camera app. Then only the tracker records, and you add the video on the set page afterwards.' },
    ],
  },
  timer: {
    title: 'Rest timer',
    items: [
      { heading: 'Rest between sets', text: 'Counts down your rest. Tap Start, or let it start by itself when you stop a set. The phone vibrates when the time is up.' },
      { heading: 'Less rest', text: 'Tap -15s, -30s or -60s to take time off, before or during the countdown. Reset puts the full time back.' },
      { heading: 'Settings', text: 'Set the default rest and whether the timer starts when a set stops in Settings, under Rest timer.' },
      { heading: 'In the background', text: 'The screen stays on while the timer runs. If you leave the app or lock the phone, a notification buzzes when the time is up. Allow notifications when asked the first time you start the timer.' },
    ],
  },
  load: {
    title: 'Planning your load',
    items: [
      { heading: 'What it does', text: 'Suggests the weight for your main set based on your last warmup set.' },
      { heading: 'Have', text: 'A set you just did, usually your last warmup: the weight, the reps and how hard it felt (RPE 1 to 10, where 10 means no reps left). Your estimated max (e1RM) shows once it is filled in.' },
      { heading: 'Want', text: 'The reps you plan to do and how hard you want the set to feel.' },
      { heading: 'Tip', text: 'A warmup that felt RPE 6 or harder gives the best suggestion. The more sets you log, the better it fits you.' },
    ],
  },
  history: {
    title: 'Your history',
    items: [
      { heading: 'Your sets', text: 'Every recorded set, newest first and grouped by day. Tap a set to see its reps, video and graph.' },
      { heading: "Today's insight", text: 'When you have sets today, compares your estimated max and bar speed against your recent sessions for that lift, and watches for speed drop across sets and reps.' },
      { heading: 'Filter', text: 'Pick a lift at the top to see only its sets.' },
      { heading: 'Numbers', text: 'Last rep is the average speed of the final rep. RPE is how hard the set was (est means estimated from bar speed). Est. 1RM is your estimated one rep max.' },
      { heading: 'Refresh', text: 'Pull down to refresh the list.' },
    ],
  },
  trends: {
    title: 'Your trends',
    items: [
      { heading: 'Speed vs effort', text: 'Shows how bar speed drops as a set gets harder. The dashed line is a starting estimate; the solid line is your own, learned from sets where you entered how hard they felt.' },
      { heading: 'Estimated max', text: 'Your estimated one rep max for each training day: the average of your 3 best sets that day, so backoff and tired sets don\'t pull it down. Only sets with a weight entered count.' },
      { heading: 'Get better estimates', text: 'Enter the RPE you felt on your sets. Sets of RPE 6 or harder teach the app the most.' },
    ],
  },
  settings: {
    title: 'Settings',
    items: [
      { heading: 'Server', text: 'The address the app sends your sets to. Tap Test to check the connection.' },
      { heading: 'Tracker WiFi', text: 'Add up to 5 networks, such as home and the gym, then tap Send list to tracker. The list is kept on this phone and the tracker saves a copy. Sending replaces the tracker\'s list with this one, so remove a network here and send again to take it off the tracker. The tracker joins the strongest saved network in range, and moves to another one if its network drops.' },
      { heading: 'When Bluetooth is on', text: 'To save battery and memory, the tracker\'s setup (Bluetooth plus its own WiFi hotspot) turns on by itself only for the first 2 minutes after it starts, and only if it has no saved WiFi, can\'t join any of them, or the signal is weak (below -75 dBm, 1 bar on its screen). With good WiFi it stays off. To add a network while the tracker is already on good WiFi, press its button: setup turns on for 2 minutes. Its screen shows Setup and the time left. Without the app, join the hotspot VBT-Tracker-XXXX (name on the screen, no password) and the setup page opens, or go to 192.168.4.1. Whichever you finish first, the app or the page, closes both.' },
      { heading: 'Tracker screen', text: 'The top line shows the WiFi name, signal strength in dBm and bars (the IP address shows for 10 seconds after it joins). Below that it says what it is doing: Searching WiFi, Joining <name>, Wrong password, No saved WiFi, Connecting to server, then ready once the server answers.' },
      { heading: 'Units and sync', text: 'Pick kg or lb. The default sync offset moves new videos forward or back if the speed numbers run ahead of or behind the movement.' },
      { heading: 'Recording', text: 'Video size and quality for filming in the app, and whether the original video is saved to your gallery by default. The file button on the Record screen changes that for the next set.' },
      { heading: 'Rest timer', text: 'How long the rest timer runs, and whether it starts by itself when you stop a set.' },
      { heading: 'Lifts', text: 'Add your own lifts and variations such as pause squat. A variation counts toward its main lift\'s estimates while learning is on.' },
    ],
  },
  set: {
    title: 'Set details',
    items: [
      { heading: 'Video', text: 'Plays the set with the live bar speed and rep number on top. Tap a rep in the table to jump to it. Tap the speaker to turn the sound on or off. Change the playback speed from the player\'s settings (the gear on Android).' },
      { heading: 'Graph', text: 'Bar speed over the set, with each rep shaded. Tap a point to move the video there. Pinch or use + and - to zoom in, and drag sideways to move along.' },
      { heading: 'Numbers', text: 'Avg is the average speed of a rep, Peak its top speed, ROM (range of motion) how far the bar moved, and Drop how much slower it was than your fastest rep.' },
      { heading: 'Leave a rep out', text: 'Long press a rep to leave it out of the numbers, and again to bring it back.' },
      { heading: 'Sync', text: 'If the speed numbers run ahead of or behind the movement, nudge the video with the Sync buttons.' },
      { heading: 'Speed overlay video', text: 'Makes a copy of the video with the speed drawn on it, ready to save or share.' },
      { heading: 'Details', text: 'Fix the lift name, weight, how hard it felt (RPE) and notes. Entering RPE improves your estimates.' },
    ],
  },
}

// The web app (iPhone and other browsers) films and saves differently and has no Bluetooth, so a few items
// read differently there. Keyed by the heading they replace; null removes the item.
const WEB: Partial<Record<HelpTopic, Record<string, { heading: string; text: string } | null>>> = {
  record: {
    'Film the set': { heading: 'Film the set', text: 'Prop the phone up so the whole bar path is in view. To film in landscape, tap the phone button until its icon shows how you will hold the phone: upright, top to the left, or top to the right. The screen stays upright and the saved video comes out the right way up. The video records with sound. Save it to Photos from the set page.' },
    'Camera off': { heading: 'Camera off', text: 'Tap the camera button to turn it off (it shows a slash) and film with your phone\'s camera app. Tap Record, then film the set in your camera app. The tracker keeps recording while you are away. Come back, tap Stop set, then add the video on the set page. It lines up by the time it was recorded.' },
  },
  timer: {
    'In the background': { heading: 'Keep the page open', text: 'A browser can\'t buzz or notify in the background, so keep this page open while you rest. Where the browser can, the phone vibrates when the time is up.' },
  },
  settings: {
    'Tracker WiFi': { heading: 'Tracker WiFi', text: 'The browser can\'t use Bluetooth, so set the tracker\'s WiFi from its setup hotspot. Join the network VBT-Tracker-XXXX (name on the tracker\'s screen, no password) and the setup page opens, or go to 192.168.4.1. Save up to 5 networks there, such as home and the gym. The tracker joins the strongest saved network in range, and moves to another one if its network drops.' },
    'When Bluetooth is on': { heading: 'When setup is on', text: 'To save battery and memory, the tracker\'s setup hotspot turns on by itself only for the first 2 minutes after it starts, and only if it has no saved WiFi, can\'t join any of them, or the signal is weak (below -75 dBm, 1 bar on its screen). With good WiFi it stays off. Its screen shows Setup and the time left.' },
    Recording: { heading: 'Recording', text: 'Video size and quality for filming in the app, up to 1080p in a browser. Film 4K with your camera app and add it on the set page.' },
  },
  set: {
    Video: { heading: 'Video', text: 'Plays the set with the live bar speed and rep number on top. Tap a rep in the table to jump to it. Tap the speaker to turn the sound on or off. Change the playback speed from the player\'s menu. Save video to Photos opens the share sheet, where Save Video puts it in your Photos.' },
  },
}
if (Platform.OS === 'web') {
  for (const [topic, swaps] of Object.entries(WEB) as [HelpTopic, NonNullable<(typeof WEB)[HelpTopic]>][]) {
    HELP[topic].items = HELP[topic].items.flatMap((i) => (i.heading in swaps ? (swaps[i.heading] ? [swaps[i.heading]!] : []) : [i]))
  }
}
