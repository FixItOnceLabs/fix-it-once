import type { FileKind, Files, Platform, Theme, ThemeStore, WordStore } from './types'

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })

class IndexedDbWords implements WordStore {
  private db?: Promise<IDBDatabase>

  private open() {
    // These stored names are from before the app was renamed. Changing them would lose people's words.
    this.db ??= (async () => {
      const request = indexedDB.open('fix-once', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('words')
      return done(request)
    })()
    return this.db
  }

  async load() {
    const table = (await this.open()).transaction('words').objectStore('words')
    const [keys, values] = await Promise.all([done(table.getAllKeys()), done(table.getAll())])
    return keys.map((key, i): [string, string] => [String(key), String(values[i])])
  }

  async save(changed: [string, string][], removed: string[]) {
    const change = (await this.open()).transaction('words', 'readwrite')
    const table = change.objectStore('words')
    for (const [from, to] of changed) table.put(to, from)
    for (const from of removed) table.delete(from)
    await new Promise<void>((resolve, reject) => {
      change.oncomplete = () => resolve()
      change.onabort = () => reject(change.error)
    })
  }
}

const ACCEPT: Record<FileKind, string> = {
  any: '.srt,video/*,audio/*',
  srt: '.srt',
  wordList: '.json',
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

export const browserPlatform: Platform = { words: new IndexedDbWords(), files, theme }
