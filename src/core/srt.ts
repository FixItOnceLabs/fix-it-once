export interface Cue {
  id: number
  /** The timing line exactly as it was in the file. */
  time: string
  /** Seconds. */
  start: number
  end: number
  text: string
  /** WebVTT only: the lines between the subtitle before this one and its timing line. */
  lead?: readonly string[]
  /** Saved words the user chose not to use in this subtitle. */
  skipped: readonly string[]
}

const STAMP = String.raw`(?:(\d+):)?(\d+):(\d+)[,.](\d+)`
const TIME = new RegExp(String.raw`^\s*${STAMP}\s*-->(?:\s*${STAMP})?`)
/** Formatting such as <i> or {\an8}. */
export const TAG = /<[^<>]*>|\{\\[^}]*\}/g

const seconds = (h = '0', m = '0', s = '0', fraction = '0') => +h * 3600 + +m * 60 + +`${s}.${fraction}`

/** Removes blank lines, because a blank line would end the subtitle. */
export const tidy = (text: string) =>
  text.replace(/\r\n?/g, '\n').replace(/\n(?:[^\S\n]*\n)+/g, '\n').replace(/^\n|\n$/g, '')

export function parseSrt(source: string): Cue[] {
  const lines = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n')
  const found = lines.flatMap((line, at) => {
    const match = TIME.exec(line)
    return match ? [{ at, match }] : []
  })
  return found.map(({ at, match: m }, id) => {
    const next = found[id + 1]?.at
    let stop = next ?? lines.length
    // Leave out the next subtitle's number.
    if (next !== undefined && stop - 1 > at && /^\s*\d+\s*$/.test(lines[stop - 1]!)) stop--
    const start = seconds(m[1], m[2], m[3], m[4])
    return {
      id,
      time: lines[at]!,
      start,
      end: m[7] === undefined ? start : seconds(m[5], m[6], m[7], m[8]),
      text: tidy(lines.slice(at + 1, stop).join('\n')),
      skipped: [],
    }
  })
}

export const formatSrt = (cues: readonly Cue[]) =>
  cues.map((cue, i) => `${i + 1}\n${cue.time}\n${cue.text}`).join('\n\n') + '\n'

/** Reads UTF-8, UTF-16 and, failing those, Windows-1252. */
export function decodeText(bytes: Uint8Array): string {
  const type = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8'
  try {
    return new TextDecoder(type, { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}
