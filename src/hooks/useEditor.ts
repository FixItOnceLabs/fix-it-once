import { useCallback, useMemo, useRef, useState } from 'react'
import * as editor from '@/core/editor'
import { findSuggestions, type Suggestion } from '@/core/memory'
import { mergeNames, removeName, saveName, type Name, type NameBook, type Pair } from '@/core/names'
import type { Cue } from '@/core/srt'
import { parseSubtitles } from '@/core/subtitles'
import { count } from '@/lib/utils'
import type { NameStore } from '@/platform/types'

export interface Notice {
  kind: 'info' | 'error'
  text: string
  /** Names to offer a fix for everywhere, or 'all' for the whole name book. */
  offer?: string[] | 'all'
  canUndo?: boolean
  /** About the name book, so its window and the start screen show it too. */
  aboutNames?: boolean
  /** Offers a backup of the name book. */
  backUp?: boolean
}

/** What the last action did, so the lines involved can show it. */
export interface Recent { kind: 'learned' | 'used'; pairs: Pair[]; ids: Set<number> }

interface State { project: editor.Project; notice?: Notice; recent?: Recent }

const NONE: Suggestion[] = []
const HISTORY = 200

export function useEditor(store: NameStore, savedNames: NameBook, savedBackedUp: boolean, storageBlocked: boolean) {
  const [state, setState] = useState<State>({ project: { ...editor.emptyProject, names: savedNames } })
  const [blocked, setBlocked] = useState(storageBlocked)
  const [backedUp, setBackedUp] = useState(savedBackedUp)
  const current = useRef(state)
  const history = useRef<editor.Project[]>([])
  const exported = useRef<readonly Cue[]>(state.project.cues)

  const show = useCallback((next: State) => {
    const before = current.current.project.names, after = next.project.names
    current.current = next
    setState(next)
    if (before === after) return
    const changed = [...after.values()].filter((entry) => before.get(entry.name) !== entry)
    const removed = [...before.keys()].filter((name) => !after.has(name))
    if (!changed.length && !removed.length) return
    setBackedUp(false)
    store.save(changed, removed).catch(() => setBlocked(true))
  }, [store])

  const actions = useMemo(() => {
    const project = () => current.current.project
    const change = (next: editor.Project, notice?: Notice, recent?: Recent) => {
      history.current = [...history.current.slice(1 - HISTORY), project()]
      show({ project: next, notice: notice && { canUndo: true, ...notice }, recent })
    }
    const changeNames = (names: NameBook, text: string) =>
      change({ ...project(), names }, { kind: 'info', text, offer: 'all', aboutNames: true })
    const waiting = () => current.current.notice?.offer ?? 'all'
    return {
      say: (kind: Notice['kind'], text: string, more: Partial<Notice> = {}) => show({ ...current.current, notice: { kind, text, ...more } }),
      dismiss: () => show({ ...current.current, notice: undefined }),

      /** Returns false if the text holds no subtitles. The open file is then left alone. */
      open(fileName: string, source: string): boolean {
        const subtitles = parseSubtitles(source), { cues } = subtitles
        if (!cues.length) return false
        const replacing = project().cues.length > 0
        exported.current = cues
        change({ ...project(), ...subtitles, fileName },
          { kind: 'info', text: `Opened ${fileName}, ${count(cues.length, 'line')}.`, offer: 'all', canUndo: replacing })
        return true
      },
      edit(id: number, text: string) {
        const { project: next, learned } = editor.editCue(project(), id, text)
        if (next === project()) return
        if (learned.length) change(next, { kind: 'info', text: 'Saved to your name book.', offer: learned.map((p) => p.to) }, { kind: 'learned', pairs: learned, ids: new Set([id]) })
        else change(next)
      },
      use(id: number, used: Suggestion) {
        change(editor.useName(project(), id, used), { kind: 'info', text: 'Fixed.', offer: [used.name] }, { kind: 'used', pairs: [used], ids: new Set([id]) })
      },
      skip(id: number, from: string) {
        change(editor.skipName(project(), id, from), { kind: 'info', text: 'Left as it was.', offer: waiting() })
      },
      useMatches(approved: readonly editor.Match[]) {
        const ids = new Set(approved.map(({ cue }) => cue.id))
        const pairs = [...new Map(approved.map(({ suggestion: s }) => [s.from, s])).values()]
        change(editor.useMatches(project(), approved),
          { kind: 'info', text: `Fixed ${count(approved.length, 'match', 'matches')} in ${count(ids.size, 'line')}.` }, { kind: 'used', pairs, ids })
      },

      saveName(entry: Name, was?: string) {
        changeNames(saveName(project().names, entry, was), `Saved “${entry.name}”.`)
      },
      deleteName(name: string) {
        change({ ...project(), names: removeName(project().names, name) }, { kind: 'info', text: `Deleted “${name}”.`, aboutNames: true })
      },
      addNames(list: readonly Name[]) {
        const { book, added, updated, same, kept } = mergeNames(project().names, list)
        const text = [
          `Added ${count(added, 'name')}.`, updated && `Updated ${updated}.`, same && `${same} already there.`,
          kept && `Kept your own fix for ${count(kept, 'spelling')}.`,
        ].filter(Boolean).join(' ')
        if (added || updated) changeNames(book, text)
        else show({ ...current.current, notice: { kind: 'info', text, aboutNames: true } })
      },
      markBackedUp() {
        setBackedUp(true)
        store.markBackedUp().catch(() => setBlocked(true))
      },

      undo() {
        const last = history.current.pop()
        if (last) show({ project: last, notice: { kind: 'info', text: 'Undone.', offer: 'all' } })
      },
      markExported: () => { exported.current = project().cues },
      hasUnsavedEdits: () => project().cues !== exported.current,
    }
  }, [show, store])

  const { project, notice, recent } = state
  const cache = useRef({ names: project.names, found: new WeakMap<Cue, Suggestion[]>() })
  const suggestions = useMemo(() => {
    if (cache.current.names !== project.names) cache.current = { names: project.names, found: new WeakMap() }
    const { found } = cache.current, all = new Map<number, Suggestion[]>()
    for (const cue of project.cues) {
      let list = found.get(cue)
      if (!list) {
        list = findSuggestions(project.names, cue)
        found.set(cue, list.length ? list : NONE)
      }
      if (list.length) all.set(cue.id, list)
    }
    return all
  }, [project.cues, project.names])

  return { project, notice, recent, suggestions, blocked, backedUp, actions }
}

export type EditorActions = ReturnType<typeof useEditor>['actions']
