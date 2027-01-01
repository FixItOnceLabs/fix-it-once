import { useCallback, useMemo, useRef, useState } from 'react'
import * as editor from '@/core/editor'
import { findSuggestions, type Suggestion } from '@/core/memory'
import { removeName, saveName, type Name, type NameBook, type Pair } from '@/core/names'
import { sampleSrt, starterNames, TOPICS, type TopicId } from '@/core/samples'
import { addLists, namesInUse, openSeries, ownNames, putBack, removeSeries, SAMPLE, type Books, type Lists } from '@/core/series'
import type { Cue } from '@/core/srt'
import { parseSubtitles } from '@/core/subtitles'
import { count, seconds } from '@/lib/utils'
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

export function useEditor(store: NameStore, savedBooks: Books, savedBackedUp: boolean, storageBlocked: boolean) {
  const [state, setState] = useState<State>({ project: { ...editor.emptyProject, ...savedBooks } })
  const [blocked, setBlocked] = useState(storageBlocked)
  const [backedUp, setBackedUp] = useState(savedBackedUp)
  const current = useRef(state)
  const history = useRef<editor.Project[]>([])
  const exported = useRef<readonly Cue[]>(state.project.cues)

  const show = useCallback((next: State) => {
    const before = current.current.project, after = next.project, work: Promise<void>[] = []
    current.current = next
    setState(next)
    const save = (was: NameBook | undefined, now: NameBook, series?: string) => {
      if (was === now) return
      const changed = [...now.values()].filter((entry) => was?.get(entry.name) !== entry)
      const removed = [...was?.keys() ?? []].filter((name) => !now.has(name))
      if (changed.length || removed.length || !was) work.push(store.save(changed, removed, series))
    }
    save(before.names, after.names)
    for (const [name, now] of after.series) if (name !== SAMPLE) save(before.series.get(name), now, name)
    for (const name of before.series.keys()) if (name !== SAMPLE && !after.series.has(name)) work.push(store.removeSeries(name))
    if (work.length) setBackedUp(false)
    if (before.current !== after.current && after.current !== SAMPLE) work.push(store.setCurrent(after.current))
    Promise.all(work).catch(() => setBlocked(true))
  }, [store])

  const actions = useMemo(() => {
    const project = () => current.current.project
    const change = (next: editor.Project, notice?: Notice, recent?: Recent) => {
      history.current = [...history.current.slice(1 - HISTORY), project()]
      show({ project: next, notice: notice && { canUndo: true, ...notice }, recent })
    }
    const changeNames = (next: editor.Project, text: string) =>
      change(next, { kind: 'info', text, offer: 'all', aboutNames: true })
    const waiting = () => current.current.notice?.offer ?? 'all'
    return {
      say: (kind: Notice['kind'], text: string, more: Partial<Notice> = {}) => show({ ...current.current, notice: { kind, text, ...more } }),
      dismiss: () => show({ ...current.current, notice: undefined }),

      /** Returns false if the text holds no subtitles. The open file is then left alone. */
      open(fileName: string, source: string, made = false): boolean {
        const subtitles = parseSubtitles(source), { cues } = subtitles
        if (!cues.length) return false
        const replacing = project().cues.length > 0
        // Subtitles made here aren't in any file yet.
        exported.current = made ? [] : cues
        change({ ...removeSeries(project(), SAMPLE), ...subtitles, fileName },
          { kind: 'info', text: made ? `Made ${count(cues.length, 'line')}. Check them before you export.` : `Opened ${fileName}, ${count(cues.length, 'line')}.`, offer: 'all', canUndo: replacing })
        return true
      },
      /** Opens one of the two sample files. The first one starts with a fresh name book of its own. */
      openSample(topic: TopicId, part: 0 | 1) {
        const subtitles = parseSubtitles(sampleSrt(topic, part)), now = project()
        exported.current = subtitles.cues
        change({
          ...now, ...subtitles, fileName: TOPICS[topic].files[part]![0], current: SAMPLE,
          series: part ? now.series : new Map(now.series).set(SAMPLE, starterNames(topic)),
        }, part ? { kind: 'info', text: `Opened the sample, ${count(subtitles.cues.length, 'line')}.`, offer: 'all' } : undefined)
      },
      shift(ms: number, fromId?: number) {
        const next = editor.shiftTimes(project(), ms, fromId), moved = next.cues.filter((cue, i) => cue !== project().cues[i]).length
        if (moved) change(next, { kind: 'info', text: `Moved ${count(moved, 'line')} ${seconds(ms)} ${ms > 0 ? 'later' : 'earlier'}.`, offer: 'all' })
      },
      edit(id: number, text: string) {
        const { project: next, learned } = editor.editCue(project(), id, text)
        if (next === project()) return
        if (learned.length) change(next, { kind: 'info', text: next.names === project().names && next.current && next.current !== SAMPLE ? `Saved to the names for “${next.current}”.` : 'Saved to your name book.', offer: learned.map((p) => p.to) }, { kind: 'learned', pairs: learned, ids: new Set([id]) })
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

      /** `inSeries` says where the name belongs, if a series is open. */
      saveName(entry: Name, was?: string, inSeries?: boolean) {
        const names = saveName(namesInUse(project()), entry, was)
        changeNames(putBack(project(), names, inSeries === undefined ? undefined : { names: [entry.name], inSeries }), `Saved “${entry.name}”.`)
      },
      deleteName(name: string) {
        change(putBack(project(), removeName(namesInUse(project()), name)), { kind: 'info', text: `Deleted “${name}”.`, aboutNames: true })
      },
      addNames(lists: Lists) {
        const { books, added, updated, same, kept } = addLists(project(), lists), newSeries = books.series.size - project().series.size
        const text = [
          `Added ${count(added, 'name')}${!lists.series && books.current ? ` to “${books.current}”` : ''}.`, newSeries > 0 && `Added ${count(newSeries, 'series', 'series')}.`,
          updated && `Updated ${updated}.`, same && `${same} already there.`, kept && `Kept your own fix for ${count(kept, 'spelling')}.`,
        ].filter(Boolean).join(' ')
        if (added || updated || newSeries) changeNames(books, text)
        else show({ ...current.current, notice: { kind: 'info', text, aboutNames: true } })
      },
      openSeries(name: string) {
        change(openSeries(project(), name), { kind: 'info', text: name ? `Using the names for “${name}”.` : 'Using only your main name book.', offer: 'all', canUndo: false })
      },
      deleteSeries(name: string) {
        change(removeSeries(project(), name), { kind: 'info', text: `Deleted the series “${name}” and its names.`, aboutNames: true })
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
      hasUnsavedEdits: () => project().current !== SAMPLE && project().cues !== exported.current,
    }
  }, [show, store])

  const { project, notice, recent } = state
  const names = namesInUse(project)
  const cache = useRef({ names, found: new WeakMap<Cue, Suggestion[]>() })
  const suggestions = useMemo(() => {
    if (cache.current.names !== names) cache.current = { names, found: new WeakMap() }
    const { found } = cache.current, all = new Map<number, Suggestion[]>()
    for (const cue of project.cues) {
      let list = found.get(cue)
      if (!list) {
        list = findSuggestions(names, cue)
        found.set(cue, list.length ? list : NONE)
      }
      if (list.length) all.set(cue.id, list)
    }
    return all
  }, [project.cues, names])

  return { project, names, own: project.current ? ownNames(project) : undefined, notice, recent, suggestions, blocked, backedUp, actions }
}

export type EditorActions = ReturnType<typeof useEditor>['actions']
