import { Platform } from 'react-native'

// Instructions shown by the info button on each screen.
export type HelpTopic = 'record' | 'timer' | 'load' | 'history' | 'trends' | 'settings' | 'set'
export type Help = { title: string; items: { heading: string; text: string }[] }

export const HELP: Record<HelpTopic, Help> = {
  record: {
    title: 'Recording a set',
    items: [
      { heading: 'Before you start', text: 'Clip the tracker to the bar and switch it on. Tracker connection status will be displayed on the screen.' },
      { heading: 'Pick the lift', text: 'Choose the lift, and a variation if you use one, as well as enter the weight.' },
      { heading: 'Recording options', text: 'Press the phone icon to toggle between landscape/portrait mode. Toggle the file button to save the original video after stopping. Camera itself can also be turned off.' },
      { heading: 'Record', text: 'Tap Record, do your reps, then tap Stop set. Optionally, enable rest timer settings to start the timer once you end your set.' },
      { heading: 'Learning option', text: 'With learning on, the set helps personalise your effort (RPE) and max estimates. Turn it off for light warmup sets.' },
    ],
  },
  timer: {
    title: 'Rest timer',
    items: [
      { heading: 'Rest between sets', text: 'Counts down your rest. Tap Start, or let it start by itself when you stop a set. The phone vibrates when the time is up.' },
      { heading: 'Settings', text: 'Set the default rest and whether the timer starts when a set stops in Settings, under Rest timer.' },
    ],
  },
  load: {
    title: 'Load calculator',
    items: [
      { heading: 'What it does', text: 'Suggests the weight for your main set based on your last warmup set.' },
      { heading: 'Tip', text: 'A warmup that felt RPE 6 or harder gives the best suggestion. The more sets you log, the better it fits you.' },
    ],
  },
  history: {
    title: 'Your history',
    items: [
      { heading: 'Your sets', text: 'Every recorded set, newest first and grouped by day. Tap a set to see its reps, video and graph.' },
      { heading: "Today's insight", text: 'Help you measure your tank for the day. Data measured includes strength (based on e1rm) and fatigue level (velocity drop across reps).' },
      { heading: 'Numbers', text: 'Last rep is the average speed of the final rep. RPE is how hard the set was (est means estimated from bar speed). Est. 1RM is your estimated one rep max.' },
      { heading: 'Refresh', text: 'Pull down to refresh the list.' },
    ],
  },
  trends: {
    title: 'Your trends',
    items: [
      { heading: 'Speed vs effort', text: 'Illustrates how bar speed drops as a set gets harder.' },
      { heading: 'Estimated max', text: 'Tracks e1rm across training sessions for each lift.' },
      { heading: 'Get better estimates', text: 'Enter the RPE you felt on your sets. Sets of RPE 6 or harder helps personalize the estimation algorithm the most.' },
    ],
  },
  settings: {
    title: 'Settings',
    items: [
      { heading: 'Server', text: 'The address the app sends your sets to. Tap Test to check the connection.' },
      { heading: 'Tracker WiFi', text: 'Add up to 5 networks, such as home and the gym, then tap Send list to tracker. The list is kept on this phone and the tracker saves a copy. Sending replaces the tracker\'s list with this one, so remove a network here and send again to take it off the tracker. The tracker joins the strongest saved network in range, and moves to another one if its network drops.' },
      { heading: 'When Bluetooth is on', text: 'To save battery and memory, the tracker\'s setup (Bluetooth plus its own WiFi hotspot) turns on by itself only for the first 2 minutes after it starts, and only if it has no saved WiFi, can\'t join any of them, or the signal is weak (below -75 dBm, 1 bar on its screen). With good WiFi it stays off. To add a network while the tracker is already on good WiFi, press its button: setup turns on for 2 minutes. Its screen shows Setup and the time left. Without the app, join the hotspot Vitesse-XXXX (name on the screen, no password) and the setup page opens, or go to 192.168.4.1. Whichever you finish first, the app or the page, closes both.' },
      { heading: 'Tracker screen', text: 'The top line shows the WiFi name, signal strength in dBm and bars (the IP address shows for 10 seconds after it joins). Below that it says what it is doing: Searching WiFi, Joining <name>, Wrong password, No saved WiFi, Connecting to server, then ready once the server answers.' },
      { heading: 'Units and sync', text: 'Pick kg or lb. The default sync offset moves new videos forward or back if the speed numbers run ahead of or behind the movement.' },
      { heading: 'Recording', text: 'Video size and quality for filming in the app, and whether the original video is saved to your gallery by default. The file button on the Record screen changes that for the next set.' },
      { heading: 'Rest timer', text: 'How long the rest timer runs, and whether it starts by itself when you stop a set. Each main lift has its own rest, which its variations use too. Start again and Reset go back to the rest of the last lift.' },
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
    'Recording options': { heading: 'Recording options', text: 'Press the phone icon to toggle between landscape/portrait mode. Save the video to Photos from the set page. Camera itself can also be turned off: tap Record, film in your camera app, come back and tap Stop set, then add the video on the set page.' },
  },
  settings: {
    'Tracker WiFi': { heading: 'Tracker WiFi', text: 'The browser can\'t use Bluetooth, so set the tracker\'s WiFi from its setup hotspot. Join the network Vitesse-XXXX (name on the tracker\'s screen, no password) and the setup page opens, or go to 192.168.4.1. Save up to 5 networks there, such as home and the gym. The tracker joins the strongest saved network in range, and moves to another one if its network drops.' },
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
