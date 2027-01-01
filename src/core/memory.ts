import { isCommon } from './common'
import { diff } from './diff'
import { contains, findHits, isDense, makeIndex, replaceAll, type Hit } from './matching'
import { fold, type Name, type NameBook, type Pair } from './names'
import { canBeNear, hear, nearness, ofText, sizesNear, type Sound } from './near'
import { TAG, type Cue } from './srt'

export interface Suggestion extends Pair {
  /** The entry in the name book. */
  name: string
  /** A saved wrong spelling, the name in the wrong capitals, or a spelling that sounds like it. */
  kind: 'saved' | 'capitals' | 'near'
  hits: Hit[]
}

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

const OWNER = /['’]s$/i

/** Learns the name itself from "wulamulu's" becoming "Woolloomooloo's", or from "shivorns" becoming "Siobhan's". */
function withoutOwner(from: string, to: string): [string, string] {
  if (!OWNER.test(to)) return [from, to]
  const a = OWNER.test(from) ? from.replace(OWNER, '') : /\p{Lu}/u.test(to) ? from.replace(/s$/i, '') : from
  const b = to.replace(OWNER, '')
  return a && a !== from && (OWNER.test(from) ? a !== b : fold(a) !== fold(b)) ? [a, b] : [from, to]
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
      if (!from || !to || from === to || !contains(before, from) || !contains(after, to)) continue
      const [f, t] = withoutOwner(from, to)
      pairs.push({ from: f, to: t })
    }
  }
  return pairs
}

// Ordinary words that are also names. In lower case they are almost never the name.
const ORDINARY = new Set(('will may mark rose grace hope faith bill jack dawn summer april june august march sunny crystal amber ruby ' +
  'angel apple target shell chase frank grant gene drew rich nick penny olive iris violet jasmine daisy holly robin victor miles dean ' +
  'earl duke king baker cook young brown white black green wood stone rock river lake hill field church bush bridge ford ' +
  'turkey china india chad jordan georgia paris nice reading bath orange corona windows word excel teams slack zoom').split(' '))

interface Lookup {
  words: Map<string, string>
  saved(text: string): string[]
  capitals(text: string): string[]
  byLower: Map<string, string>
  /** Spellings that are never a near miss: every name, and every wrong spelling already saved. */
  known: Set<string>
  kept: Set<string>
  /** Smallest first. */
  near: { name: string; sound: Sound; words: number }[]
  found: Map<string, { to: string; name: string; score: number } | undefined>
  maxWords: number
}

const lookups = new WeakMap<NameBook, Lookup>()
function lookup(book: NameBook): Lookup {
  let made = lookups.get(book)
  if (made) return made
  const names: Name[] = [...book.values()], kept = new Set(names.filter((n) => n.keep).map((n) => fold(n.name)))
  const used = names.filter((n) => !n.keep)
  const words = new Map(used.flatMap((n) => n.wrong.filter((w) => !kept.has(w)).map((w) => [w, n.name] as const)))
  const byLower = new Map(used
    .filter(({ name }) => name !== name.toLowerCase() && (name.match(/\p{L}/gu)?.length ?? 0) > 3)
    .map(({ name }) => [fold(name), name] as const)
    .filter(([lower]) => !words.has(lower) && !kept.has(lower) && !ORDINARY.has(lower)))
  const near = used.filter((n) => canBeNear(n.name)).map(({ name }) => ({ name, sound: hear(name), words: name.split(' ').length }))
    .sort((a, b) => a.sound.size - b.sound.size)
  made = {
    words, byLower, kept, near, saved: makeIndex(words.keys()), capitals: makeIndex(byLower.keys()),
    known: new Set([...names.map((n) => fold(n.name)), ...words.keys()]), found: new Map(),
    maxWords: Math.max(0, ...near.map((n) => n.words)),
  }
  lookups.set(book, made)
  return made
}

/** The name that a few words sound like. */
function nearest(from: string, count: number, { near, found }: Lookup) {
  if (found.has(from)) return found.get(from)
  let best: { to: string; name: string; score: number } | undefined
  // Everyday words are not a mistake, unless two of them together sound exactly like a name: "glow berry".
  const common = from.split(' ').every(isCommon)
  const own = hear(from), single = own.text.endsWith('s') ? ofText(own.text.slice(0, -1)) : own
  const smallest = sizesNear(single.size)[0], largest = sizesNear(own.size)[1]
  for (const n of common && count === 1 ? [] : near) {
    if (n.sound.size < smallest) continue
    if (n.sound.size > largest) break
    // Captions split a name into one word too many, or join two words.
    if (Math.abs(n.words - count) > 1) continue
    // "priyankas" stays plural. Whether it needs an apostrophe is for the user to say.
    const plural = own !== single && !n.sound.text.endsWith('s')
    const score = nearness(plural ? single : own, n.sound)
    if (score <= (common ? 0 : 1) && score < (best?.score ?? Infinity)) best = { to: plural ? `${n.name}s` : n.name, name: n.name, score }
  }
  found.set(from, best)
  return best
}

const WORD = /[\p{L}\p{M}\p{N}]+(?:['’-][\p{L}\p{M}\p{N}]+)*/gu

function findNear(text: string, look: Lookup) {
  const out: { from: string; to: string; name: string; score: number; words: number; hit: Hit }[] = []
  if (!look.near.length) return out
  // Tags become the same length of something that is neither a word nor a space.
  const words = [...text.replace(TAG, (tag) => '|'.repeat(tag.length)).matchAll(WORD)]
  const folded = words.map((w) => w[0].normalize('NFC').toLowerCase()), bare = folded.map((w) => w.replace(OWNER, ''))
  const phrase = (i: number, count: number) => [...folded.slice(i, i + count - 1), bare[i + count - 1]!].join(' ')
  // Words of a name that is already there, such as "Velmora Balm" in "the Velmora Balm", are not a near miss.
  const there = words.map(() => false)
  for (let i = 0; i < words.length; i++)
    for (let count = 1; count <= look.maxWords && i + count <= words.length; count++)
      if (look.known.has(phrase(i, count))) there.fill(true, i, i + count)
  for (let i = 0; i < words.length; i++) {
    for (let count = 1; count <= look.maxWords + 1 && i + count <= words.length; count++) {
      if (count > 1) {
        const before = words[i + count - 2]!
        if (/\S/.test(text.slice(before.index + before[0].length, words[i + count - 1]!.index))) break
      }
      if (there[i + count - 1]) break
      if (there[i]) continue
      const from = phrase(i, count), match = nearest(from, count, look)
      if (match) {
        // The place is known, so there is no need to search the line for it again.
        const at = words[i]!.index, last = words[i + count - 1]!
        const found = text.slice(at, last.index + last[0].replace(OWNER, '').length)
        if (found.normalize('NFC').replace(/\s+/g, ' ') !== match.to) out.push({ from, ...match, words: count, hit: { at, found } })
      }
    }
  }
  return out.sort((a, b) => a.score - b.score || a.words - b.words)
}

const overlaps = (a: readonly Hit[], b: readonly Hit[]) =>
  a.some((x) => b.some((y) => x.at < y.at + y.found.length && y.at < x.at + x.found.length))

/** Names to fix in a subtitle, apart from those the user skipped there. */
export function findSuggestions(book: NameBook, cue: Pick<Cue, 'text' | 'skipped'>): Suggestion[] {
  if (!book.size) return []
  const { text, skipped } = cue, look = lookup(book), out: Suggestion[] = []
  const add = (from: string, to: string, kind: Suggestion['kind']) => {
    if (skipped.includes(from) || out.some((s) => s.from === from)) return
    const hits = findHits(text, from, to)
    if (hits.length) out.push({ from, to, name: to, kind, hits })
  }
  for (const from of look.saved(text)) add(from, look.words.get(from)!, 'saved')
  // A line all in capitals is a style, not a mistake.
  if (/\p{Ll}/u.test(text.replace(TAG, '')))
    for (const from of look.capitals(text)) add(from, look.byLower.get(from)!, 'capitals')
  const near = findNear(text, look), places = new Map<string, Hit[]>()
  for (const { from, hit } of near) places.set(from, [...(places.get(from) ?? []), hit])
  for (const { from, to, name } of near) {
    const hits = places.get(from)!
    if (!skipped.includes(from) && !out.some((s) => overlaps(s.hits, hits))) out.push({ from, to, name, kind: 'near', hits })
  }
  return out.sort((a, b) => a.hits[0]!.at - b.hits[0]!.at)
}

export const applyPairs = (text: string, pairs: readonly Pair[]) =>
  pairs.reduce((result, { from, to }) => replaceAll(result, from, to), text)

/** The wrong spelling to save once a near miss has been approved. */
export const spellingOf = ({ from, to, name }: Suggestion) => (to === name ? from : from.replace(/s$/, ''))
