export const agent = navigator.userAgent
// An iPad says it is a Mac.
export const isIos = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
