import type { Name } from '@/core/names'

/**
 * Everything the app needs from the system it runs on.
 * browser.ts is the web version. A desktop version would supply its own.
 */
export interface Platform {
  names: NameStore
  files: Files
  theme: ThemeStore
}

export interface NameStore {
  /** `backedUp` is false if the name book has changed since its last backup. */
  load(): Promise<{ names: Name[]; backedUp: boolean }>
  /** Saves only what changed, so two open windows don't undo each other's names. */
  save(changed: Name[], removed: string[]): Promise<void>
  markBackedUp(): Promise<void>
}

export type FileKind = 'any' | 'subtitles' | 'names'

export interface Files {
  /** Asks the user for a file. Undefined if they change their mind. */
  open(kind: FileKind): Promise<File | undefined>
  save(name: string, text: string): Promise<void>
}

export type Theme = 'light' | 'dark'

export interface ThemeStore {
  /** Undefined means follow the system. */
  load(): Theme | undefined
  save(theme: Theme): void
}
