import { isCommon } from './common'
import type { Language } from './names'
import { namesInUse, ownNames, type Books } from './series'

/** A word as it was heard. Times are in seconds. */
export interface Word { text: string; start: number; end: number; /** Written without a space before it. */ join?: boolean }

export interface Spoken {
  label: string
  /** TinyASR's file for it. One file holds several languages. */
  pack: string
  bytes: number
  /** The file's SHA-256. */
  sha256: string
  /** Which spelling in the name book belongs to it. */
  names?: Language
  beta?: boolean
  /** Written in another alphabet, so English words inside it stand out. */
  otherScript?: boolean
  /**
   * For a language where TinyASR leaves out a lot of speech. It then hears the recording in short pieces, and the number
   * at this place in the unpacked file is changed: it says how ready the model is to write nothing.
   */
  skips?: { at: number; was: number; now: number }
}

/** The languages on offer, by TinyASR's code for them. */
export const SPOKEN = {
  en: { label: 'English', pack: 'en-ru-uk', bytes: 33_400_935, sha256: '5215d4e6c90b9c119f1267862d83833ba5b6ea9c28c5df4ebefe4265e26f2f53' },
  hi: { label: 'Hindi', pack: 'hi-mr-ur', bytes: 31_845_582, sha256: 'e3e961db0dfb0fc7508b70015280a1e7aae97d5a458840ca08b7d475e59a94ed', names: 'hi', otherScript: true },
  te: { label: 'Telugu', pack: 'ta-te-kn-ml', bytes: 38_749_394, sha256: '650a602c38c3472f0edc7aed79419fa059dc1b8887dc2e49e2333503add04853', names: 'te', beta: true, otherScript: true, skips: { at: 41_078_472, was: 1.0063533782958984, now: -0.4936466217041016 } },
  ms: { label: 'Malay', pack: 'id-ms', bytes: 31_307_736, sha256: '5f4dc3a9a59b4ffbac3dfcef3cbd487c1859cb3967f38c1400e7a85230ae7eac', names: 'ms' },
  'zh-Hans': { label: 'Chinese (Simplified)', pack: 'zh', bytes: 37_248_428, sha256: '533cd1ccf30fc6f4e0308dfa81f80f0323bacc51a927c1850a24e7a8e176bb59', names: 'zh', otherScript: true },
} as const satisfies Record<string, Spoken>
export type SpokenCode = keyof typeof SPOKEN
export const spoken = (code: SpokenCode): Spoken => SPOKEN[code]
export const isSpoken = (value: unknown): value is SpokenCode => typeof value === 'string' && Object.hasOwn(SPOKEN, value)

/** How hard to listen for the names. On real recordings, 3 and more wrote names that nobody said. */
export const HINTS = { off: 0, normal: 1.3, strong: 2 } as const
export type HintLevel = keyof typeof HINTS
export const isHintLevel = (value: unknown): value is HintLevel => typeof value === 'string' && Object.hasOwn(HINTS, value)

const MOST_HINTS = 32, LONGEST_HINT = 60

/** The names to listen for: the series' own first, then those that have been misspelled most often. */
export function hintsFor(books: Books, code: SpokenCode): string[] {
  const { names: language } = spoken(code), own = ownNames(books)
  const entries = [...namesInUse(books).values()]
    .sort((a, b) => Number(own.has(b.name)) - Number(own.has(a.name)) || b.wrong.length - a.wrong.length)
  const hints = new Set<string>()
  for (const entry of entries) {
    const text = ((language && entry.other[language]) || entry.name).replace(/[\p{C}\s]+/gu, ' ').trim()
    if (!/\p{L}/u.test(text) || text.length > LONGEST_HINT || (!/\s/.test(text) && /^[a-z]+$/i.test(text) && isCommon(text.toLowerCase()))) continue
    hints.add(text)
    if (hints.size === MOST_HINTS) break
  }
  return [...hints]
}

/** A gap shorter than this, in seconds, means that a piece ended while someone was still speaking. */
const SPEAKING = 0.5

/** Adds the words of the next short piece, and takes away the marks that only come from where the sound was cut. */
export function addPiece(words: Word[], piece: readonly Word[]) {
  const last = words.at(-1), first = piece[0]
  if (last && first && first.start - last.end < SPEAKING) last.text = last.text.replace(/(?<=.)[.…]+$/u, '')
  const open = new Set<string>()
  for (const word of piece) {
    let { text } = word
    for (const quote of ["'", '"']) {
      if (text.startsWith(quote) && text.length > 1) open.add(quote)
      // TinyASR often ends a Telugu sentence with a quotation mark that was never opened.
      if (text.endsWith(quote) && !open.delete(quote)) text = text.slice(0, -1)
    }
    if (text) words.push({ ...word, text })
  }
}

export interface Line { start: number; end: number; text: string }

/** Marks such as the vowel signs of Hindi and Telugu take no room of their own. */
const width = (text: string) => [...text.replace(/\p{M}/gu, '')].length
const TITLE = /^(mr|mrs|ms|dr|st|prof|sr|jr|[a-hj-z])\.$/i
const endsSentence = (text: string) => /[.?!…。？！।]["'”’)」』]*$/u.test(text) && !TITLE.test(text.trim().split(' ').at(-1)!)
const PAUSE_MARK = /[,;:，、；：]["'”’)]*$/u

interface Shape { line: number; perSecond: number }
const shape = (code: SpokenCode): Shape => (code === 'zh-Hans' ? { line: 16, perSecond: 9 } : { line: 42, perSecond: 17 })

const LONGEST = 6, SHORTEST = 1, LINGER = 0.5, GAP = 0.08
/** A silence this long always starts a new subtitle. */
const SILENCE = 1.2

const write = (words: readonly Word[]) => words.reduce((text, w) => text + (text && !w.join ? ' ' : '') + w.text, '')

/** Breaks a long subtitle into two lines of about the same length. */
function wrap(words: readonly Word[], line: number): string {
  const text = write(words)
  if (width(text) <= line) return text
  let best = text, least = Infinity
  for (let i = 1; i < words.length; i++) {
    if (words[i]!.join && !endsSentence(words[i - 1]!.text) && !PAUSE_MARK.test(words[i - 1]!.text) && /[\p{L}\p{N}]$/u.test(words[i - 1]!.text) && /^[a-z0-9]/i.test(words[i]!.text)) continue
    if (/^[\p{P}]/u.test(words[i]!.text)) continue
    const first = write(words.slice(0, i)), second = write(words.slice(i)), longer = Math.max(width(first), width(second))
    const cost = longer - (PAUSE_MARK.test(first) || endsSentence(first) ? 6 : 0) + (longer > line ? 100 : 0)
    if (cost < least) { least = cost; best = `${first}\n${second}` }
  }
  return best
}

/** Turns the words that were heard into subtitles that are short enough to read and stay long enough to be read. */
export function toLines(words: readonly Word[], code: SpokenCode): Line[] {
  const { line, perSecond } = shape(code), most = line * 2
  const fits = (part: readonly Word[]) => width(write(part)) <= most && part.at(-1)!.end - part[0]!.start <= LONGEST
  const split = (part: readonly Word[]): (readonly Word[])[] => {
    if (fits(part) || part.length < 2) return [part]
    const whole = width(write(part))
    let at = 1, best = -Infinity
    for (let i = 1; i < part.length; i++) {
      const before = part[i - 1]!, pause = part[i]!.start - before.end
      if (/^\p{P}/u.test(part[i]!.text)) continue
      // A break is best near the middle, after a comma or at a pause.
      const balance = 1 - Math.abs(2 * (width(write(part.slice(0, i))) / whole) - 1)
      const worth = balance * 2 + (PAUSE_MARK.test(before.text) ? 0.8 : 0) + Math.min(pause, 0.8)
      if (worth > best) { best = worth; at = i }
    }
    return [...split(part.slice(0, at)), ...split(part.slice(at))]
  }

  const sentences: Word[][] = []
  let open: Word[] = []
  for (const word of words) {
    const last = open.at(-1)
    if (last && (word.start - last.end > SILENCE || endsSentence(last.text))) { sentences.push(open); open = [] }
    open.push(word)
  }
  if (open.length) sentences.push(open)

  // Short sentences said one after the other share a subtitle.
  const parts: (readonly Word[])[] = []
  for (const part of sentences.flatMap(split)) {
    const before = parts.at(-1), both = before && [...before, ...part]
    const short = (p: readonly Word[]) => width(write(p)) < line / 2
    if (before && both && (short(before) || short(part)) && part[0]!.start - before.at(-1)!.end < 0.6 && width(write(both)) <= line * 1.5 && fits(both)) parts[parts.length - 1] = both
    else parts.push(part)
  }

  return parts.map((part, i) => {
    const start = part[0]!.start, said = Math.max(part.at(-1)!.end, start)
    const next = parts[i + 1]?.[0]!.start ?? Infinity
    const wanted = Math.max(said + LINGER, start + SHORTEST, start + width(write(part)) / perSecond)
    return { start, end: Math.max(said, Math.min(wanted, next - GAP), start + 0.1), text: wrap(part, line) }
  })
}

const stamp = (seconds: number) => {
  const ms = Math.max(0, Math.round(seconds * 1000)), two = (n: number) => String(Math.floor(n)).padStart(2, '0')
  return `${two(ms / 3_600_000)}:${two((ms / 60_000) % 60)}:${two((ms / 1000) % 60)},${String(ms % 1000).padStart(3, '0')}`
}
export const toSrt = (lines: readonly Line[]) =>
  lines.map(({ start, end, text }, i) => `${i + 1}\n${stamp(start)} --> ${stamp(end)}\n${text}\n`).join('\n')

/** True for a line in another alphabet that also holds English letters. */
export const mixesEnglish = (text: string) => /[a-z]{2}/i.test(text)
