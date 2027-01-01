import { fromPairs, type Name } from '@/core/names'
import { isTopic } from '@/core/samples'
import { isHintLevel, isSpoken } from '@/core/speech'
import { speech } from './speech'
import type { FileKind, Files, Install, InstallOffer, NameStore, Platform, Remembered, SavedNames, Theme } from './types'

const agent = navigator.userAgent
// An iPad says it is a Mac.
const isIos = /iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)
const isSafari = isIos || (/Safari/.test(agent) && !/Chrom|Android|Firefox/.test(agent))
const isInstalled = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true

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

const SERIES = 'series:'

/**
 * `names` holds each main entry under its correct spelling. `about` holds facts about the whole book,
 * and the names of each series under `series:` and its name. An older copy of the app ignores those.
 */
class IndexedDbNames implements NameStore {
  // Safari deletes what a site saved after 7 days of use without a visit to it, unless it is on the Home Screen.
  mayExpire = isSafari && !isInstalled
  private db?: Promise<IDBDatabase>
  private open = () => (this.db ??= openDb('fix-it-once', 'names', 'about'))

  async load(): Promise<SavedNames> {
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
    const read = db.transaction(['names', 'about']), about = read.objectStore('about')
    const [names, keys, values] = await Promise.all([
      done(read.objectStore('names').getAll() as IDBRequest<Name[]>), done(about.getAllKeys()), done(about.getAll())])
    const facts = new Map(keys.map((key, i) => [String(key), values[i] as unknown]))
    return {
      names, backedUp: !facts.get('changed'), current: String(facts.get('current') ?? ''),
      series: [...facts].filter(([key]) => key.startsWith(SERIES)).map(([key, list]) => [key.slice(SERIES.length), list as Name[]]),
    }
  }

  async save(changed: Name[], removed: string[], series?: string) {
    const change = (await this.open()).transaction(['names', 'about'], 'readwrite'), about = change.objectStore('about')
    if (series === undefined) {
      const table = change.objectStore('names')
      for (const key of removed) table.delete(key)
      for (const entry of changed) table.put(entry, entry.name)
    } else {
      const now = new Map(((await done(about.get(SERIES + series))) as Name[] | undefined)?.map((n) => [n.name, n]))
      for (const key of removed) now.delete(key)
      for (const entry of changed) now.set(entry.name, entry)
      about.put([...now.values()], SERIES + series)
    }
    about.put(true, 'changed')
    await finished(change)
    // Asks the browser to keep the names when space runs low. Firefox would interrupt with a question, so it isn't asked.
    if (!/Firefox/.test(agent)) void navigator.storage?.persist?.().catch(() => {})
  }

  private async about(write: (about: IDBObjectStore) => void) {
    const change = (await this.open()).transaction('about', 'readwrite')
    write(change.objectStore('about'))
    await finished(change)
  }
  removeSeries = (name: string) => this.about((about) => { about.delete(SERIES + name); about.put(true, 'changed') })
  setCurrent = (series: string) => this.about((about) => { about.put(series, 'current') })
  markBackedUp = () => this.about((about) => { about.delete('changed') })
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
      // A phone's file picker can grey out kinds it doesn't know, such as SRT. The app checks the file anyway.
      if (!isIos && !/Android/.test(agent)) input.accept = ACCEPT[kind]
      input.onchange = () => resolve(input.files?.[0])
      input.oncancel = () => resolve(undefined)
      input.click()
    }),
  async save(name, text) {
    const file = new File([text], name, { type: 'text/plain' })
    // On an iPhone or iPad the share sheet has "Save to Files". A download can get lost in an installed app.
    if (isIos && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] })
        return true
      } catch (e) {
        if ((e as DOMException).name === 'AbortError') return false
      }
    }
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = name
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60_000)
    return true
  },
}

const remembered = <T extends string>(key: string, valid: (value: unknown) => value is T): Remembered<T> => ({
  load() {
    try {
      const saved = localStorage.getItem(key)
      return valid(saved) ? saved : undefined
    } catch {
      return undefined
    }
  },
  save(value) {
    try { localStorage.setItem(key, value) } catch { /* The choice lasts until the page closes. */ }
  },
})

let offer: InstallOffer | undefined = isIos && !isInstalled && location.protocol === 'https:' ? 'by hand' : undefined
const watchers = new Set<(offer: InstallOffer | undefined) => void>()
const setOffer = (next: InstallOffer | undefined) => { offer = next; for (const watcher of watchers) watcher(next) }
// Sent by Chrome and Edge, often before the page is drawn.
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault()
  setOffer(() => { void (e as Event & { prompt(): Promise<unknown> }).prompt(); setOffer(undefined) })
})
addEventListener('appinstalled', () => setOffer(undefined))

const install: Install = {
  watch(change) {
    watchers.add(change)
    change(offer)
    return () => watchers.delete(change)
  },
}

// Keeps a copy of the app itself, so it opens without a connection. The one-file version doesn't need it.
if (import.meta.env.MODE === 'production' && 'serviceWorker' in navigator && location.protocol.startsWith('http')) {
  addEventListener('load', () => { navigator.serviceWorker.register('./sw.js').catch(() => {}) })
  // Some hosts, such as GitHub Pages, can't send the headers that make speech-to-text fast. sw.js adds them from the
  // next load on, so a first visit loads once more, unless the person has already started.
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (crossOriginIsolated || navigator.userActivation?.hasBeenActive !== false || sessionStorage.getItem('fix-it-once-loaded')) return
    sessionStorage.setItem('fix-it-once-loaded', '1')
    location.reload()
  })
}

export const browserPlatform: Platform = {
  names: new IndexedDbNames(), files, install,
  theme: remembered('fix-once-theme', (value): value is Theme => value === 'light' || value === 'dark'),
  topic: remembered('fix-it-once-topic', isTopic),
  spoken: remembered('fix-it-once-spoken', isSpoken),
  hintLevel: remembered('fix-it-once-hints', isHintLevel),
  isPhone: isIos || /Android|Mobile/.test(agent),
  // The one-file version may not connect to anything, and a browser only keeps files for an https address.
  speech: import.meta.env.MODE !== 'one-file' && isSecureContext && 'caches' in globalThis ? speech : undefined,
}
