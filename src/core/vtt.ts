import { tidy, type Cue } from './srt'

export const isVtt = (source: string) => /^\ufeff?WEBVTT(?:[ \t\r\n]|$)/.test(source)

const STAMP = String.raw`(?:(\d+):)?(\d+):(\d+)[,.](\d+)`
const TIME = new RegExp(String.raw`^\s*${STAMP}[ \t]*-->[ \t]*${STAMP}`)

const seconds = (h = '0', m = '0', s = '0', fraction = '0') => +h * 3600 + +m * 60 + +`${s}.${fraction}`

/**
 * Reads a WebVTT file. Everything that isn't a subtitle, such as styles, notes and names of
 * subtitles, is kept with the subtitle after it, so the file can be written back as it was.
 */
export function parseVtt(source: string): { cues: Cue[]; tail: string[] } {
  const lines = source.replace(/^\ufeff/, '').replace(/\r\n?/g, '\n').split('\n')
  const cues: Cue[] = []
  let lead: string[] = []
  for (let at = 0; at < lines.length; at++) {
    const line = lines[at]!, m = TIME.exec(line)
    if (!m) { lead.push(line); continue }
    const text: string[] = []
    // A blank line ends the subtitle. So does another timing line, in files that leave out the blank one.
    while (at + 1 < lines.length && lines[at + 1] !== '' && !TIME.test(lines[at + 1]!)) text.push(lines[++at]!)
    cues.push({
      id: cues.length, time: line, lead, text: text.join('\n'), skipped: [],
      start: seconds(m[1], m[2], m[3], m[4]), end: seconds(m[5], m[6], m[7], m[8]),
    })
    lead = []
  }
  return { cues, tail: lead }
}

// An arrow in the text would be read as a timing line.
const safe = (text: string) => text.replaceAll('-->', '--&gt;')

export const formatVtt = (cues: readonly Cue[], tail: readonly string[]) =>
  [...cues.flatMap((cue) => [...(cue.lead ?? []), cue.time, ...(cue.text ? [safe(cue.text)] : [])]), ...tail].join('\n')

/** Rewrites only how a time is written. The digits are copied, never recalculated. */
function times(line: string, mark: ',' | '.'): string {
  const write = (h = '', m = '', s = '', fraction = '') =>
    `${h.padStart(2, '0')}:${m.padStart(2, '0')}:${s.padStart(2, '0')}${mark}${fraction.padEnd(3, '0').slice(0, 3)}`
  const all = [...line.matchAll(new RegExp(STAMP, 'g'))].slice(0, 2).map((m) => write(m[1], m[2], m[3], m[4]))
  return `${all[0]} --> ${all[1] ?? all[0]}`
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', nbsp: '\u00a0', lrm: '\u200e', rlm: '\u200f' }
export const decodeEntities = (text: string) => text.replace(/&(amp|lt|gt|nbsp|lrm|rlm);/g, (_, name: string) => ENTITIES[name]!)

export const srtToVtt = (cues: readonly Cue[]) =>
  'WEBVTT\n\n' + cues.map((cue) => {
    const text = cue.text
      .replace(/<\/?font[^<>]*>|\{\\[^}]*\}/gi, '') // formatting WebVTT doesn't have
      .replace(/&(?!(?:amp|lt|gt|nbsp|lrm|rlm);)/g, '&amp;')
      .replace(/<(?!\/?[biu]>)/gi, '&lt;')
    return `${times(cue.time, '.')}\n${safe(tidy(text))}`
  }).join('\n\n') + '\n'

export const vttToSrt = (cues: readonly Cue[]) =>
  cues.map((cue, i) => {
    const text = decodeEntities(cue.text.replace(/<(?!\/?[biu]>)[^<>]*>/g, ''))
    return `${i + 1}\n${times(cue.time, ',')}\n${text.split('\n').filter((line) => line.trim()).join('\n')}`
  }).join('\n\n') + '\n'
