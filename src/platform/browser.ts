import { fromPairs, type Name } from '@/core/names'
import type { FileKind, Files, NameStore, Platform, Theme, ThemeStore } from './types'

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

const finished = (change: IDBTransaction) =>
  new Promise<void>((resolve, reject) => {
    change.oncomplete = () => resolve()
    change.onabort = () => reject(change.error)
  })

const openDb = (name: string, ...tables: string[]) => {
  const request = indexedDB.open(name, 1)
  request.onupgradeneeded = () => { for (const table of tables) request.result.createObjectStore(table) }
  return done(request)
}

/** The corrections saved by the first version, old spelling to new. They are only read, so they stay as a safety copy. */
async function oldWords(): Promise<[string, string][]> {
  const db = await openDb('fix-once', 'words')
  const table = db.transaction('words').objectStore('words')
  const [keys, values] = await Promise.all([done(table.getAllKeys()), done(table.getAll())])
  db.close()
  return keys.map((key, i) => [String(key), String(values[i])])
}

/** `names` holds each entry under its correct spelling. `about` holds facts about the whole book. */
class IndexedDbNames implements NameStore {
  private db?: Promise<IDBDatabase>
  private open = () => (this.db ??= openDb('fix-it-once', 'names', 'about'))

  async load() {
    const db = await this.open()
    if (!(await done(db.transaction('about').objectStore('about').get('moved')))) {
      const old = fromPairs(await oldWords())
      const change = db.transaction(['names', 'about'], 'readwrite'), about = change.objectStore('about')
      // Asked again, because another window may have moved them by now.
      if (!(await done(about.get('moved')))) {
        for (const [key, entry] of old) change.objectStore('names').put(entry, key)
        about.put(true, 'moved')
        if (old.size) about.put(true, 'changed')
      }
      await finished(change)
    }
    const read = db.transaction(['names', 'about'])
    const [names, changed] = await Promise.all([
      done(read.objectStore('names').getAll() as IDBRequest<Name[]>), done(read.objectStore('about').get('changed'))])
    return { names, backedUp: !changed }
  }

  async save(changed: Name[], removed: string[]) {
    const change = (await this.open()).transaction(['names', 'about'], 'readwrite')
    const table = change.objectStore('names')
    for (const key of removed) table.delete(key)
    for (const entry of changed) table.put(entry, entry.name)
    change.objectStore('about').put(true, 'changed')
    await finished(change)
  }

  async markBackedUp() {
    const change = (await this.open()).transaction('about', 'readwrite')
    change.objectStore('about').delete('changed')
    await finished(change)
  }
}

const ACCEPT: Record<FileKind, string> = {
  any: '.srt,.vtt,video/*,audio/*',
  subtitles: '.srt,.vtt',
  names: '.csv,.json',
}

const files: Files = {
  open: (kind) =>
    new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = ACCEPT[kind]
      input.onchange = () => resolve(input.files?.[0])
      input.oncancel = () => resolve(undefined)
      input.click()
    }),
  async save(name, text) {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }))
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
  },
}

const theme: ThemeStore = {
  load() {
    try {
      const saved = localStorage.getItem('fix-once-theme')
      return saved === 'light' || saved === 'dark' ? saved : undefined
    } catch {
      return undefined
    }
  },
  save(value: Theme) {
    try { localStorage.setItem('fix-once-theme', value) } catch { /* The choice lasts until the page closes. */ }
  },
}

export const browserPlatform: Platform = { names: new IndexedDbNames(), files, theme }
