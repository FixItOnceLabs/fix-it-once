import type { SpokenCode, Word } from '@/core/speech'

/** What the page asks of the worker. Each worker does one job and is then thrown away, so a crash leaves nothing behind. */
export interface Job {
  kind: 'transcribe' | 'detect'
  /** Where the engine's files are. */
  base: string
  /** The file itself, or its sound if only the page could decode it. */
  sound: File | Float32Array<ArrayBuffer>
  code: SpokenCode
  hints: string
  strength: number
  /** One for each extra thread, which the page has already started. */
  helpers: MessagePort[]
}

export type Trouble = 'offline' | 'changed' | 'no sound' | 'unreadable' | 'memory' | 'broken'

export type Progress =
  | { step: 'download'; loaded: number; total: number }
  | { step: 'start' }
  | { step: 'listen'; done: number; total: number; heard: string }

export type Answer =
  | { type: 'progress'; progress: Progress }
  | { type: 'words'; words: Word[] }
  | { type: 'language'; code?: SpokenCode; sure: number }
  | { type: 'trouble'; trouble: Trouble }
