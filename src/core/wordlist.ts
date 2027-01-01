import type { Words } from './memory'

export const formatWordList = (words: Words) =>
  JSON.stringify({ app: 'fix-once', version: 1, words: [...words].map(([from, to]) => ({ from, to })) }, null, 2) + '\n'

/** Reads an exported word list. Returns undefined if the file isn't one. */
export function parseWordList(source: string): Words | undefined {
  let data: unknown
  try { data = JSON.parse(source.replace(/^\ufeff/, '')) } catch { return undefined }
  const list = (data as { app?: unknown; words?: unknown } | null)
  if (list?.app !== 'fix-once' || !Array.isArray(list.words)) return undefined
  const words = new Map<string, string>()
  for (const entry of list.words as ({ from?: unknown; to?: unknown } | null)[]) {
    if (typeof entry?.from !== 'string' || typeof entry.to !== 'string') continue
    const clean = (text: string) => text.normalize('NFC').replace(/\s+/g, ' ').trim()
    const from = clean(entry.from).toLowerCase(), to = clean(entry.to)
    if (from && to && from !== to && from.length <= 200 && to.length <= 200) words.set(from, to)
  }
  return words
}

/** Adds an imported list. Where both have a word, the one already saved is kept. */
export function mergeWords(words: Words, imported: Words) {
  const next = new Map(words)
  let added = 0, kept = 0
  for (const [from, to] of imported) {
    if (!next.has(from)) { next.set(from, to); added++ } else if (next.get(from) !== to) kept++
  }
  return { words: next as Words, added, kept }
}
