import type { Name } from '@/core/names'
import type { TopicId } from '@/core/samples'

/**
 * Everything the app needs from the system it runs on.
 * browser.ts is the web version. A desktop version would supply its own.
 */
export interface Platform {
  names: NameStore
  files: Files
  theme: Remembered<Theme>
  topic: Remembered<TopicId>
  install: Install
}

export interface SavedNames {
  names: Name[]
  series: [name: string, names: Name[]][]
  /** The series that was open last, or ''. */
  current: string
  /** False if anything has changed since the last backup. */
  backedUp: boolean
}

export interface NameStore {
  /** True if this browser deletes what it saved for sites that aren't opened for a while. */
  mayExpire: boolean
  load(): Promise<SavedNames>
  /** Saves only what changed, so two open windows don't undo each other's names. Adds the series if it is new. */
  save(changed: Name[], removed: string[], series?: string): Promise<void>
  removeSeries(name: string): Promise<void>
  setCurrent(series: string): Promise<void>
  markBackedUp(): Promise<void>
}

export type FileKind = 'any' | 'subtitles' | 'names'

export interface Files {
  /** Asks the user for a file. Undefined if they change their mind. */
  open(kind: FileKind): Promise<File | undefined>
  /** False if the user changed their mind. */
  save(name: string, text: string): Promise<boolean>
}

export type Theme = 'light' | 'dark'

/** A small choice kept between visits. Undefined until it is made. */
export interface Remembered<T> {
  load(): T | undefined
  save(value: T): void
}

/** How to add the app to this device: a function that asks the user, or `by hand` where only the user can do it. */
export type InstallOffer = (() => void) | 'by hand'
export interface Install {
  /** Calls back now and whenever the offer changes. Returns a function that stops it. */
  watch(change: (offer: InstallOffer | undefined) => void): () => void
}
