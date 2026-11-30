// A browser can't buzz in the background, so the rest timer only buzzes (where the browser can) while the page is open.
export const BUZZ = [0, 600, 300, 600, 300, 600]
export const scheduleRestAlert = (_endAt: number) => {}
export const cancelRestAlert = () => {}
