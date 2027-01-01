import { useCallback, useMemo, useRef, useState } from 'react'
import * as editor from '@/core/editor'
import { findSuggestions, type Pair, type Suggestion, type Words } from '@/core/memory'
import { parseSrt, type Cue } from '@/core/srt'
import { mergeWords } from '@/core/wordlist'
import { count } from '@/lib/utils'
import type { WordStore } from '@/platform/types'

export interface Notice {
  kind: 'info' | 'error'
  text: string
  /** Old spellings to offer a fix for everywhere, or 'all' for every saved word. */
  offer?: string[] | 'all'
  canUndo?: boolean
  /** About the word list, so the words window shows it too. */
  aboutWords?: boolean
}

/** What the last action did, so the lines involved can show it. */
export interface Recent { kind: 'learned' | 'used'; pairs: Pair[]; ids: Set<number> }

interface State { project: editor.Project; notice?: Notice; recent?: Recent }

const NONE: Suggestion[] = []
const HISTORY = 200

export function useEditor(store: WordStore, savedWords: Words, storageBlocked: boolean) {
  const [state, setState] = useState<State>({ project: { ...editor.emptyProject, words: savedWords } })
  const [blocked, setBlocked] = useState(storageBlocked)
  const current = useRef(state)
  const history = useRef<editor.Project[]>([])
  const exported = useRef<readonly Cue[]>(state.project.cues)

  const show = useCallback((next: State) => {
    const before = current.current.project.words, after = next.project.words
    current.current = next
    setState(next)
    if (before === after) return
    const changed = [...after].filter(([from, to]) => before.get(from) !== to)
    const removed = [...before.keys()].filter((from) => !after.has(from))
    store.save(changed, removed).catch(() => setBlocked(true))
  }, [store])

  const actions = useMemo(() => {
    const project = () => current.current.project
    const change = (next: editor.Project, notice?: Notice, recent?: Recent) => {
      history.current = [...history.current.slice(1 - HISTORY), project()]
      show({ project: next, notice: notice && { canUndo: true, ...notice }, recent })
    }
    const waiting = () => current.current.notice?.offer ?? 'all'
    return {
      say: (kind: Notice['kind'], text: string, aboutWords = false) => show({ ...current.current, notice: { kind, text, aboutWords } }),
      dismiss: () => show({ ...current.current, notice: undefined }),

      /** Returns false if the text holds no subtitles. The open file is then left alone. */
      open(fileName: string, source: string): boolean {
        const cues = parseSrt(source)
        if (!cues.length) return false
        const replacing = project().cues.length > 0
        exported.current = cues
        change({ ...project(), fileName, cues },
          { kind: 'info', text: `Opened ${fileName}, ${count(cues.length, 'line')}.`, offer: 'all', canUndo: replacing })
        return true
      },
      edit(id: number, text: string) {
        const { project: next, learned } = editor.editCue(project(), id, text)
        if (next === project()) return
        if (learned.length) change(next, { kind: 'info', text: 'Saved to your words.', offer: learned.map((p) => p.from.toLowerCase()) }, { kind: 'learned', pairs: learned, ids: new Set([id]) })
        else change(next)
      },
      use(id: number, pair: Pair) {
        change(editor.useWord(project(), id, pair), { kind: 'info', text: 'Fixed.', offer: waiting() }, { kind: 'used', pairs: [pair], ids: new Set([id]) })
      },
      skip(id: number, from: string) {
        change(editor.skipWord(project(), id, from), { kind: 'info', text: 'Left as it was.', offer: waiting() })
      },
      useEverywhere(offer: NonNullable<Notice['offer']>) {
        const before = project(), next = editor.useWordEverywhere(before, offer === 'all' ? undefined : offer)
        const ids = new Set(next.cues.filter((cue, i) => cue !== before.cues[i]).map((cue) => cue.id))
        const pairs = [...before.words].filter(([from]) => offer === 'all' || offer.includes(from)).map(([from, to]) => ({ from, to }))
        change(next, { kind: 'info', text: `Fixed ${count(ids.size, 'line')}.` }, { kind: 'used', pairs, ids })
      },
      forget(from: string) {
        change(editor.forgetWord(project(), from), { kind: 'info', text: `Forgot “${from}”.`, aboutWords: true })
      },
      importWords(list: Words) {
        const { words, added, kept } = mergeWords(project().words, list)
        const text = `Added ${count(added, 'word')}.${kept ? ` Kept your own fix for ${kept} already saved.` : ''}`
        if (added) change({ ...project(), words }, { kind: 'info', text, offer: 'all', aboutWords: true })
        else show({ ...current.current, notice: { kind: 'info', text, aboutWords: true } })
      },
      undo() {
        const last = history.current.pop()
        if (last) show({ project: last, notice: { kind: 'info', text: 'Undone.' } })
      },
      markExported: () => { exported.current = project().cues },
      hasUnsavedEdits: () => project().cues !== exported.current,
    }
  }, [show])

  const { project, notice, recent } = state
  const cache = useRef({ words: project.words, found: new WeakMap<Cue, Suggestion[]>() })
  const suggestions = useMemo(() => {
    if (cache.current.words !== project.words) cache.current = { words: project.words, found: new WeakMap() }
    const { found } = cache.current, all = new Map<number, Suggestion[]>()
    for (const cue of project.cues) {
      let list = found.get(cue)
      if (!list) {
        list = findSuggestions(project.words, cue)
        found.set(cue, list.length ? list : NONE)
      }
      if (list.length) all.set(cue.id, list)
    }
    return all
  }, [project.cues, project.words])

  return { project, notice, recent, suggestions, blocked, actions }
}

export type EditorActions = ReturnType<typeof useEditor>['actions']
