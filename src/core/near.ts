/**
 * Near-miss spellings, such as Wulamulu for Woolloomooloo.
 * Words are first written the way they sound, then compared. Vowels count half, because
 * captions mostly get those wrong.
 */
const LATIN = /^[\p{Script=Latin}\p{M}\s'’-]+$/u
const MIN_LETTERS = 5
/** How much of a name may be wrong. */
const SLACK = 0.27

const SOUNDS: [RegExp, string][] = [
  [/[^a-z]/g, ''], [/^(?:ng|kn|gn)/, 'n'], [/^wr/, 'r'], [/^x/, 's'],
  [/ght/g, 't'], [/ph/g, 'f'], [/sch|sh|ch/g, 'S'], [/th/g, 't'], [/([bdgk])h/g, '$1'],
  [/ck|q/g, 'k'], [/c(?=[eiy])/g, 's'], [/c/g, 'k'], [/x/g, 'ks'], [/z/g, 's'],
  [/oo|ou/g, 'u'], [/ee|ie|ea/g, 'i'], [/y/g, 'i'], [/(.)\1+/g, '$1'],
]
export const sound = (text: string) =>
  SOUNDS.reduce((s, [find, put]) => s.replace(find, put), text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase())

const isVowel = (c: string) => 'aeiou'.includes(c)
const weight = (c: string) => (isVowel(c) ? 0.5 : 1)

/** How much has to change to turn one into the other. Stops early once it is over the limit. */
function distance(a: Sound, b: Sound, limit: number): number {
  const width = b.text.length
  let row = new Float64Array(width + 1), next = new Float64Array(width + 1)
  for (let j = 1; j <= width; j++) row[j] = row[j - 1]! + b.weights[j - 1]!
  for (let i = 0; i < a.text.length; i++) {
    const x = a.text[i], w = a.weights[i]!
    let least = (next[0] = row[0]! + w)
    for (let j = 1; j <= width; j++) {
      const y = b.weights[j - 1]!
      const swap = x === b.text[j - 1] ? 0 : Math.max(w, y)
      const cost = (next[j] = Math.min(row[j - 1]! + swap, row[j]! + w, next[j - 1]! + y))
      if (cost < least) least = cost
    }
    if (least > limit) return Infinity
    ;[row, next] = [next, row]
  }
  return row[width]!
}

/** Only real names are looked for this way: with a capital, in Latin letters, and not too short. */
export const canBeNear = (name: string) =>
  LATIN.test(name) && /\p{Lu}/u.test(name) && name.replace(/\P{L}/gu, '').length >= MIN_LETTERS

/** A spelling as its sounds, with what it takes to compare it quickly. */
export interface Sound { text: string; weights: number[]; size: number }
export const hear = (spelling: string): Sound => ofText(sound(spelling))
export function ofText(text: string): Sound {
  const weights = [...text].map(weight)
  return { text, weights, size: weights.reduce((sum, w) => sum + w, 0) }
}

/** The smallest and largest names that something this size could be a near miss of. */
export const sizesNear = (size: number): [number, number] => [size / (1 + SLACK), size / (1 - SLACK)]

/** 0 is the same sound, 1 is at the limit, Infinity is no match. */
export function nearness(a: Sound, b: Sound): number {
  const limit = b.size * SLACK, x = a.text, y = b.text
  if (!x || Math.abs(a.size - b.size) > limit) return Infinity
  // Captions mostly get the first sound right. If not, the next one has to be: Cafuna for Tafuna, Emerposa for Mariposa.
  const sameStart = x[0] === y[0]
  if (!sameStart && x[1] !== y[1] && x[0] !== y[1] && x[1] !== y[0]) return Infinity
  return (distance(a, b, limit) + (sameStart ? 0 : 0.2)) / limit
}
