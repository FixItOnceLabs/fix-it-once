import type { Name } from '@/core/names'
import type { TopicId } from '@/core/samples'
import type { HintLevel, SpokenCode, Word } from '@/core/speech'
import type { Progress, Trouble } from './speech/messages'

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
  /** Undefined where speech-to-text can't run, such as in the one-file version. */
  speech?: Speech
  spoken: Remembered<SpokenCode>
  hintLevel: Remembered<HintLevel>
  isPhone: boolean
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

export interface Heard { code: SpokenCode; /** From 0 to 1. */ sure: number }
export interface Speech {
  /** True if the page was closed or crashed in the middle of a job. */
  stoppedLastTime: boolean
  /** True once the language pack is on this device. */
  isSaved(code: SpokenCode): Promise<boolean>
  /** Gives the words that were said, or what went wrong. Throws if it is stopped. */
  transcribe(file: File, options: { code: SpokenCode; hints: string[]; strength: number }, stop: AbortSignal, onProgress: (now: Progress) => void): Promise<Word[] | Trouble>
  /** Guesses the language, or says what went wrong. Undefined if it can't tell. */
  detect(file: File, stop: AbortSignal): Promise<Heard | Trouble | undefined>
}
