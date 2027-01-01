import { formatSrt, parseSrt, type Cue } from './srt'
import { formatVtt, isVtt, parseVtt, srtToVtt, vttToSrt } from './vtt'

export type Format = 'srt' | 'vtt'

export interface Subtitles {
  format: Format
  cues: readonly Cue[]
  /** WebVTT only: what comes after the last subtitle. */
  tail: readonly string[]
}

export const parseSubtitles = (source: string): Subtitles =>
  isVtt(source) ? { format: 'vtt', ...parseVtt(source) } : { format: 'srt', cues: parseSrt(source), tail: [] }

/** Writes the file in its own format, or converted to the other one. */
export function formatSubtitles({ format, cues, tail }: Subtitles, as: Format = format): string {
  if (as === format) return format === 'vtt' ? formatVtt(cues, tail) : formatSrt(cues)
  return as === 'vtt' ? srtToVtt(cues) : vttToSrt(cues)
}
