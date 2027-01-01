/** Languages a name can have its own spelling for. Translation will use these later. */
export const LANGUAGES = { ms: 'Malay', zh: 'Simplified Chinese', hi: 'Hindi', te: 'Telugu' } as const
export type Language = keyof typeof LANGUAGES

export interface Name {
  /** The correct spelling. */
  name: string
  /** Wrong spellings seen so far, in lower case. Each one belongs to one name only. */
  wrong: readonly string[]
  note: string
  /** A word to leave alone, such as a Hindi word in English subtitles. */
  keep: boolean
  other: Readonly<Partial<Record<Language, string>>>
  /** Saved by correcting a subtitle, not typed into the name book. */
  learned?: boolean
}

/** By correct spelling. */
export type NameBook = ReadonlyMap<string, Name>
export interface Pair { from: string; to: string }

export const MAX_LENGTH = 200
export const clean = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, MAX_LENGTH)
export const fold = (text: string) => clean(text).toLowerCase()

export const makeName = (name: string, more: Partial<Name> = {}): Name =>
  ({ wrong: [], note: '', keep: false, other: {}, ...more, name })

const isEmpty = (n: Name) => !n.wrong.length && !n.note && !n.keep && !Object.values(n.other).some(Boolean)

/** Takes wrong spellings away from every name but one. A learned name with nothing left goes too. */
function release(book: Map<string, Name>, spellings: readonly string[], except?: string) {
  for (const [key, entry] of book) {
    if (key === except || !entry.wrong.some((w) => spellings.includes(w))) continue
    const left = { ...entry, wrong: entry.wrong.filter((w) => !spellings.includes(w)) }
    if (left.learned && isEmpty(left)) book.delete(key)
    else book.set(key, left)
  }
}

/** Adds wrong spellings to a name, which is added too if it is new. */
export function teach(book: NameBook, to: string, spellings: readonly string[]): NameBook {
  const next = new Map(book), wrong = spellings.map(fold)
  release(next, wrong, to)
  const entry = next.get(to) ?? makeName(to, { learned: true })
  next.set(to, { ...entry, wrong: [...new Set([...entry.wrong, ...wrong])] })
  return next
}

/** Learns from corrections made in a subtitle. */
export function remember(book: NameBook, pairs: readonly Pair[]): NameBook {
  for (const { from, to } of pairs) {
    const old = book.get(from)
    // Changing a name from the book in one subtitle doesn't make it a wrong spelling everywhere.
    if (old && !old.learned) continue
    let wrong = [from]
    if (old) {
      // teh -> th, then th -> the, should teach teh -> the.
      const next = new Map(book)
      next.delete(from)
      book = next
      wrong = [...old.wrong.filter((w) => w !== fold(to)), from]
    }
    // Changing a correction back removes it, also when only the capitals differ.
    const next = new Map(book), back = [...next.values()].filter((n) => fold(n.name) === fold(from) && n.learned)
    for (const entry of back) {
      const left = { ...entry, wrong: entry.wrong.filter((w) => w !== fold(to)) }
      if (isEmpty(left)) next.delete(entry.name)
      else next.set(entry.name, left)
    }
    book = teach(next, to, wrong)
  }
  return book
}

export function removeName(book: NameBook, name: string): NameBook {
  const next = new Map(book)
  next.delete(name)
  return next
}

/** Saves a name from the form. `was` is its spelling before, if it is not new. */
export function saveName(book: NameBook, entry: Name, was?: string): NameBook {
  const { learned: _, ...typed } = entry
  const wrong = [...new Set(entry.wrong.map(fold))].filter(Boolean)
  const next = new Map<string, Name>()
  // A changed spelling stays in its place in the list.
  for (const [key, value] of book) {
    if (key === was) next.set(entry.name, { ...typed, wrong })
    else if (key !== entry.name) next.set(key, value)
  }
  next.set(entry.name, { ...typed, wrong })
  release(next, wrong, entry.name)
  return next
}

/** Adds a list. Your own entries win: they only gain what they don't have yet. */
export function mergeNames(book: NameBook, list: readonly Name[]) {
  const next = new Map(book)
  const owner = new Map([...book.values()].flatMap((n) => n.wrong.map((w) => [w, n.name])))
  let added = 0, updated = 0, same = 0, kept = 0
  for (const item of list) {
    const mine = next.get(item.name)
    const wrong = item.wrong.filter((w) => {
      const other = owner.get(w)
      if (other === undefined) owner.set(w, item.name)
      else if (other !== item.name) kept++
      return other === undefined
    })
    if (!mine) {
      // A learned entry is only its wrong spellings, so without them there is nothing to add.
      if (item.learned && !wrong.length && isEmpty({ ...item, wrong })) continue
      next.set(item.name, { ...item, wrong })
      added++
      continue
    }
    const merged: Name = {
      ...mine, wrong: [...mine.wrong, ...wrong], note: mine.note || item.note, keep: mine.keep || item.keep,
      other: { ...item.other, ...Object.fromEntries(Object.entries(mine.other).filter(([, v]) => v)) },
    }
    if (!item.learned) delete merged.learned
    if (JSON.stringify(merged) === JSON.stringify(mine)) { same++; continue }
    next.set(item.name, merged)
    updated++
  }
  return { book: next as NameBook, added, updated, same, kept }
}

/** Turns the corrections saved by earlier versions, old spelling to new, into names. */
export function fromPairs(pairs: Iterable<readonly [from: string, to: string]>): NameBook {
  let book: NameBook = new Map()
  const grouped = new Map<string, string[]>()
  for (const [from, to] of pairs) grouped.set(to, [...(grouped.get(to) ?? []), from])
  for (const [to, wrong] of grouped) book = teach(book, to, wrong)
  return book
}
