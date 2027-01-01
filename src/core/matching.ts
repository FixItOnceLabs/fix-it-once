import { TAG } from './srt'

// Scripts written without spaces between words, where word edges can't be checked.
const DENSE = new RegExp(
  ['Han', 'Hiragana', 'Katakana', 'Thai', 'Lao', 'Khmer', 'Myanmar'].map((s) => `\\p{Script=${s}}`).join('|'), 'u')
export const isDense = (text: string) => DENSE.test(text)

const LETTER = String.raw`[\p{L}\p{M}\p{N}_]`

/** A pattern for the whole word, with any line break, apostrophe style or accent encoding. */
function pattern(word: string): string {
  const form = (kind: 'NFC' | 'NFD') =>
    word.normalize(kind).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '\\s+').replace(/['’]/g, "['’]")
  const letters = [...word]
  const before = isDense(letters[0] ?? '') ? '' : `(?<!${LETTER})`
  const after = isDense(letters.at(-1) ?? '') ? '' : `(?!${LETTER})`
  return `${before}(?:${form('NFC')}|${form('NFD')})${after}`
}

const finders = new Map<string, RegExp>()
export function finder(word: string): RegExp {
  let found = finders.get(word)
  if (!found) finders.set(word, (found = new RegExp(pattern(word), 'giu')))
  return found
}

const RUN = new RegExp(`${LETTER}+`, 'gu')
const fold = (text: string) => text.normalize('NFC').toLowerCase()

/**
 * Sorts words by the first run of letters in them, so a line is only checked against
 * words it could hold. Without this, long files with many saved words are slow.
 */
export function makeIndex(words: Iterable<string>) {
  const byStart = new Map<string, string[]>(), always: string[] = []
  for (const word of words) {
    const start = isDense(word) ? undefined : fold(word).match(RUN)?.[0]
    if (!start) always.push(word)
    else if (byStart.has(start)) byStart.get(start)!.push(word)
    else byStart.set(start, [word])
  }
  return (text: string): string[] =>
    [...always, ...[...new Set(fold(text).match(RUN))].flatMap((run) => byStart.get(run) ?? [])]
}

export const contains = (text: string, word: string) => text.search(finder(word)) >= 0

export interface Hit { at: number; found: string }

const plain = (text: string) => text.normalize('NFC').replace(/’/g, "'").replace(/\s+/g, ' ')

/** Places where `from` should become `to`, leaving out tags and text that is already right. */
export function findHits(text: string, from: string, to: string): Hit[] {
  const hits = [...text.matchAll(finder(from))]
  if (!hits.length) return []
  const keep = [
    ...text.matchAll(TAG),
    ...[...text.matchAll(finder(to))].filter((m) => plain(m[0]) === plain(to) || m[0].length > from.length),
  ]
  return hits
    .filter((h) => !keep.some((k) => k.index <= h.index && h.index + h[0].length <= k.index + k[0].length))
    .map((h) => ({ at: h.index, found: h[0] }))
}

/** What replaces `found`, keeping any line break inside a phrase. */
export function fit(found: string, to: string): string {
  const gaps = found.match(/\s+/g) ?? []
  let i = 0
  return to.replace(/ /g, () => gaps[i++] ?? ' ')
}

export function replaceAll(text: string, from: string, to: string): string {
  for (const { at, found } of findHits(text, from, to).reverse())
    text = text.slice(0, at) + fit(found, to) + text.slice(at + found.length)
  return text
}
