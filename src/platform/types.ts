/**
 * Everything the app needs from the system it runs on.
 * browser.ts is the web version. A desktop version would supply its own.
 */
export interface Platform {
  words: WordStore
  files: Files
  theme: ThemeStore
}

export interface WordStore {
  load(): Promise<[from: string, to: string][]>
  /** Saves only what changed, so two open windows don't undo each other's words. */
  save(changed: [from: string, to: string][], removed: string[]): Promise<void>
}

export type FileKind = 'any' | 'srt' | 'wordList'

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
