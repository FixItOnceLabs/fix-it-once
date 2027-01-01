import { applyPairs, findCorrections, findSuggestions, spellingOf, type Suggestion } from './memory'
import { remember, teach, type NameBook, type Pair } from './names'
import { tidy, type Cue } from './srt'
import type { Subtitles } from './subtitles'

/** Everything an edit can change, so undo only has to put an old one back. */
export interface Project extends Subtitles {
  fileName: string
  names: NameBook
}

export const emptyProject: Project = { fileName: '', format: 'srt', cues: [], tail: [], names: new Map() }

const changeCue = (project: Project, id: number, change: (cue: Cue) => Cue): Project =>
  ({ ...project, cues: project.cues.map((cue) => (cue.id === id ? change(cue) : cue)) })

/** Changes a subtitle and learns from what was corrected. */
export function editCue(project: Project, id: number, value: string): { project: Project; learned: Pair[] } {
  const text = tidy(value), before = project.cues.find((cue) => cue.id === id)?.text
  if (before === undefined || before === value || before === text) return { project, learned: [] }
  const found = findCorrections(before, text), names = remember(project.names, found)
  const learned = names === project.names ? [] : found.filter(({ to }) => names.get(to) !== project.names.get(to))
  return { project: { ...changeCue(project, id, (cue) => ({ ...cue, text })), names }, learned }
}

/** An approved near miss is saved, so next time it is a known wrong spelling. */
const learnFrom = (names: NameBook, used: readonly Suggestion[]) =>
  used.filter((s) => s.kind === 'near').reduce((book, s) => teach(book, s.name, [spellingOf(s)]), names)

export const useName = (project: Project, id: number, used: Suggestion): Project => ({
  ...changeCue(project, id, (cue) => ({ ...cue, text: applyPairs(cue.text, [used]) })),
  names: learnFrom(project.names, [used]),
})

export const skipName = (project: Project, id: number, from: string) =>
  changeCue(project, id, (cue) => ({ ...cue, skipped: [...cue.skipped, from] }))

export interface Match { cue: Cue; suggestion: Suggestion }

/** Every waiting suggestion, or only those for some names. */
export const findMatches = (project: Project, only?: readonly string[]): Match[] =>
  project.cues.flatMap((cue) => findSuggestions(project.names, cue)
    .filter((s) => !only || only.includes(s.name)).map((suggestion) => ({ cue, suggestion })))

/** Uses the matches the user approved. */
export function useMatches(project: Project, approved: readonly Match[]): Project {
  const byCue = new Map<number, Suggestion[]>()
  for (const { cue, suggestion } of approved) byCue.set(cue.id, [...(byCue.get(cue.id) ?? []), suggestion])
  return {
    ...project,
    cues: project.cues.map((cue) => {
      const used = byCue.get(cue.id)
      return used ? { ...cue, text: applyPairs(cue.text, used) } : cue
    }),
    names: learnFrom(project.names, [...new Map(approved.map(({ suggestion: s }) => [s.from, s])).values()]),
  }
}

/** The subtitle on screen at a time, and the last one that has started. */
export function cueAt(cues: readonly Cue[], time: number) {
  const showing = cues.find((cue) => cue.start <= time && time < cue.end)
  return { showing, latest: showing ?? cues.findLast((cue) => cue.start <= time) }
}
