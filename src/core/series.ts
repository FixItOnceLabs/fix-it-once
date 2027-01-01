import { mergeNames, type Name, type NameBook } from './names'

/** The main name book, and one more for each series. `current` is the open series, or '' for none. */
export interface Books {
  names: NameBook
  series: ReadonlyMap<string, NameBook>
  current: string
}

/** The sample has its own names, which are never saved, so they don't end up among the user's. */
export const SAMPLE = 'Sample (not saved)'

const EMPTY: NameBook = new Map()
const layers = new WeakMap<NameBook, WeakMap<NameBook, NameBook>>()

/** A series' names on top of the main ones. Where both know a name or a wrong spelling, the series wins. */
function layer(main: NameBook, own: NameBook): NameBook {
  if (!own.size) return main
  const made = layers.get(main)?.get(own)
  if (made) return made
  const taken = new Set([...own.values()].flatMap((n) => n.wrong)), book = new Map<string, Name>()
  for (const [key, entry] of main)
    book.set(key, entry.wrong.some((w) => taken.has(w)) ? { ...entry, wrong: entry.wrong.filter((w) => !taken.has(w)) } : entry)
  for (const [key, entry] of own) {
    const under = book.get(key)
    book.set(key, under ? { ...under, ...entry, note: entry.note || under.note, other: { ...under.other, ...entry.other }, wrong: [...under.wrong, ...entry.wrong] } : entry)
  }
  if (!layers.has(main)) layers.set(main, new WeakMap())
  layers.get(main)!.set(own, book)
  return book
}

export const ownNames = ({ series, current }: Books): NameBook => series.get(current) ?? EMPTY

/** Every name in use: the main book and the open series. */
export const namesInUse = (books: Books): NameBook =>
  (books.current === SAMPLE ? ownNames(books) : layer(books.names, ownNames(books)))

/**
 * Puts a changed version of `namesInUse` back where each name came from.
 * New names go to the open series, if there is one. `home` overrules that for the names listed.
 */
export function putBack<T extends Books>(books: T, next: NameBook, home?: { names: readonly string[]; inSeries: boolean }): T {
  const before = namesInUse(books)
  if (next === before) return books
  if (!books.current) return { ...books, names: next }
  if (books.current === SAMPLE) return { ...books, series: new Map(books.series).set(SAMPLE, next) }
  const main = new Map(books.names), own = new Map(ownNames(books))
  for (const name of before.keys()) if (!next.has(name)) { main.delete(name); own.delete(name) }
  for (const [name, entry] of next) {
    const was = before.get(name), moved = home?.names.includes(name)
    if (entry === was && !moved) continue
    if (moved ? home!.inSeries : own.has(name) || !main.has(name)) {
      own.set(name, entry)
      const under = main.get(name)
      if (moved) main.delete(name)
      else if (under) main.set(name, { ...under, wrong: under.wrong.filter((w) => entry.wrong.includes(w) || !was!.wrong.includes(w)) })
    } else {
      // A spelling that only this series uses for something else still belongs to the main name.
      const hidden = (main.get(name)?.wrong ?? []).filter((w) => !was?.wrong.includes(w) && !entry.wrong.includes(w))
      main.set(name, hidden.length ? { ...entry, wrong: [...entry.wrong, ...hidden] } : entry)
      if (moved) own.delete(name)
    }
  }
  const keep = (old: NameBook, now: NameBook) => (old.size === now.size && [...now].every(([name, entry]) => old.get(name) === entry) ? old : now)
  return { ...books, names: keep(books.names, main), series: new Map(books.series).set(books.current, keep(ownNames(books), own)) }
}

/** Opens a series, and adds it if it is new. */
export const openSeries = <T extends Books>(books: T, current: string): T => ({
  ...books, current,
  series: !current || books.series.has(current) ? books.series : new Map(books.series).set(current, EMPTY),
})

export function removeSeries<T extends Books>(books: T, name: string): T {
  const series = new Map(books.series)
  series.delete(name)
  return { ...books, series, current: books.current === name ? '' : books.current }
}

/** What an imported file holds. `series` is undefined if the file says nothing about series. */
export interface Lists { names: Name[]; series?: ReadonlyMap<string, readonly Name[]> }

/** Adds names to the open series or the main book. A file that says where its names belong is followed. */
export function addLists<T extends Books>(books: T, { names, series }: Lists) {
  const total = { added: 0, updated: 0, same: 0, kept: 0 }
  const add = (into: NameBook, list: readonly Name[]) => {
    const { book, ...counts } = mergeNames(into, list)
    for (const key of Object.keys(total) as (keyof typeof total)[]) total[key] += counts[key]
    return book
  }
  if (!series) return { books: putBack(books, add(namesInUse(books), names)), ...total }
  const all = new Map(books.series)
  for (const [name, list] of series) if (name !== SAMPLE) all.set(name, add(all.get(name) ?? EMPTY, list))
  return { books: { ...books, names: add(books.names, names), series: all }, ...total }
}
