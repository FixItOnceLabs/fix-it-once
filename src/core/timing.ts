import type { Cue } from './srt'

const STAMP = /(?:(\d+):)?(\d+):(\d+)([,.])(\d+)/g

/** Moves one written time, and keeps how it was written. */
function move(stamp: string, ms: number): string {
  return stamp.replace(STAMP, (_, h: string | undefined, m: string, s: string, mark: string, fraction: string) => {
    const t = Math.max(0, (+(h ?? 0) * 3600 + +m * 60 + +s) * 1000 + +fraction.padEnd(3, '0').slice(0, 3) + ms)
    const hours = Math.floor(t / 3_600_000), two = (n: number) => String(Math.floor(n)).padStart(2, '0')
    const front = h === undefined && !hours ? '' : `${String(hours).padStart(h?.length ?? 2, '0')}:`
    return `${front}${two((t / 60_000) % 60)}:${two((t / 1000) % 60)}${mark}${String(t % 1000).padStart(3, '0')}`
  })
}

const shiftCue = (cue: Cue, ms: number): Cue => {
  let seen = 0
  const at = (seconds: number) => Math.max(0, Math.round(seconds * 1000) + ms) / 1000
  return {
    ...cue, start: at(cue.start), end: at(cue.end),
    // Only the two times at the front. What follows them, such as a position, stays.
    time: cue.time.replace(STAMP, (stamp) => (seen++ < 2 ? move(stamp, ms) : stamp)),
    // WebVTT can hold times for single words too.
    text: cue.text.replace(/<(?:\d+:)?\d+:\d+\.\d+>/g, (tag) => move(tag, ms)),
  }
}

/** Shifts every subtitle, or those from one on. */
export function shiftCues(cues: readonly Cue[], ms: number, fromId?: number): readonly Cue[] {
  if (!ms) return cues
  const first = fromId === undefined ? 0 : cues.findIndex((cue) => cue.id === fromId)
  return first < 0 ? cues : cues.map((cue, i) => (i < first ? cue : shiftCue(cue, ms)))
}

/** How far back a shift can go, in milliseconds, before a subtitle would start below zero or ahead of the one before it. */
export function earliestShift(cues: readonly Cue[], fromId?: number): number {
  const first = fromId === undefined ? 0 : Math.max(0, cues.findIndex((cue) => cue.id === fromId))
  const starts = cues.slice(first).map((cue) => cue.start), before = first ? cues[first - 1]!.start : 0
  return starts.length ? Math.min(0, Math.round((before - starts.reduce((a, b) => Math.min(a, b))) * 1000)) : 0
}
