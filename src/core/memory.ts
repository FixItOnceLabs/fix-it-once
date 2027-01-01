import { diff } from './diff'
import { contains, findHits, isDense, makeIndex, replaceAll, type Hit } from './matching'
import { TAG, type Cue } from './srt'

/** Saved corrections: the old spelling in lower case, and what it becomes. */
export type Words = ReadonlyMap<string, string>
export interface Pair { from: string; to: string }
export interface Suggestion extends Pair { hits: Hit[] }

const MAX_WORDS = 3

const splitWords = (text: string) =>
  text.normalize('NFC').replace(TAG, ' ')
    .split(/\s+|\.{2,}|[;!?…—–"“”()[\]、。！？「」『』]+|[,:](?!\d)/)
    .map((w) => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{M}\p{N}]+$/gu, ''))
    .filter(Boolean)

/** For text without spaces: narrows a changed sentence to the words that changed. */
function narrow(before: string, after: string): [string, string][] {
  if (!Intl.Segmenter) return [[before, after]]
  const segments = [...new Intl.Segmenter(undefined, { granularity: 'word' }).segment(after)]
    .map((s) => ({ start: s.index, end: s.index + s.segment.length }))
  const groups: { start: number; end: number; aStart: number; aEnd: number; words: number }[] = []
  for (const { aStart, aEnd, bStart, bEnd } of diff(before.split(''), after.split(''))) {
    const touched = segments.filter((s) => s.start < Math.max(bEnd, bStart + 1) && s.end > bStart)
    if (!touched.length) continue
    const start = touched[0]!.start, end = touched.at(-1)!.end, last = groups.at(-1)
    if (last && start < last.end) {
      last.end = Math.max(last.end, end)
      last.aEnd = aEnd + last.end - bEnd
      last.words += touched.length - 1
    } else groups.push({ start, end, aStart: aStart - (bStart - start), aEnd: aEnd + end - bEnd, words: touched.length })
  }
  return groups.filter((g) => g.words <= MAX_WORDS).map((g) => [before.slice(g.aStart, g.aEnd), after.slice(g.start, g.end)])
}

/** The corrections of up to three words that turn `before` into `after`. */
export function findCorrections(before: string, after: string): Pair[] {
  const a = splitWords(before), b = splitWords(after), pairs: Pair[] = []
  for (const { aStart, aEnd, bStart, bEnd } of diff(a, b)) {
    if (aEnd - aStart > MAX_WORDS || bEnd - bStart > MAX_WORDS) continue
    const x = a.slice(aStart, aEnd).join(' '), y = b.slice(bStart, bEnd).join(' ')
    const single = aEnd - aStart === 1 && bEnd - bStart === 1
    for (const [from, to] of isDense(y) && single ? narrow(x, y) : [[x, y] as const]) {
      // A pair that isn't in the lines as written was only split up by punctuation.
      if (from && to && from !== to && contains(before, from) && contains(after, to)) pairs.push({ from, to })
    }
  }
  return pairs
}

/** Adds corrections, removing any saved pair that says the opposite. */
export function remember(words: Words, pairs: readonly Pair[]): Words {
  const next = new Map(words)
  for (const { from, to } of pairs) {
    const key = from.toLowerCase(), back = to.toLowerCase()
    if (next.get(back)?.toLowerCase() === key) next.delete(back)
    // teh -> th, then th -> the, should teach teh -> the.
    for (const [old, became] of next) if (became === from && old !== back) next.set(old, to)
    next.set(key, to)
  }
  return next
}

const indexes = new WeakMap<Words, (text: string) => string[]>()

/** Saved words found in a subtitle, apart from those the user skipped there. */
export function findSuggestions(words: Words, cue: Pick<Cue, 'text' | 'skipped'>): Suggestion[] {
  if (!words.size) return []
  let candidates = indexes.get(words)
  if (!candidates) indexes.set(words, (candidates = makeIndex(words.keys())))
  const out: Suggestion[] = []
  for (const from of candidates(cue.text)) {
    if (cue.skipped.includes(from)) continue
    const to = words.get(from)!, hits = findHits(cue.text, from, to)
    if (hits.length) out.push({ from, to, hits })
  }
  return out.sort((a, b) => a.hits[0]!.at - b.hits[0]!.at)
}

export const applyPairs = (text: string, pairs: readonly Pair[]) =>
  pairs.reduce((result, { from, to }) => replaceAll(result, from, to), text)
