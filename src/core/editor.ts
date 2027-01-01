import { applyPairs, findCorrections, findSuggestions, remember, type Pair, type Words } from './memory'
import { tidy, type Cue } from './srt'

/** Everything an edit can change, so undo only has to put an old one back. */
export interface Project {
  fileName: string
  cues: readonly Cue[]
  words: Words
}

export const emptyProject: Project = { fileName: '', cues: [], words: new Map() }

const changeCue = (project: Project, id: number, change: (cue: Cue) => Cue): Project =>
  ({ ...project, cues: project.cues.map((cue) => (cue.id === id ? change(cue) : cue)) })

/** Changes a subtitle and learns from what was corrected. */
export function editCue(project: Project, id: number, value: string): { project: Project; learned: Pair[] } {
  const text = tidy(value), before = project.cues.find((cue) => cue.id === id)?.text
  if (before === undefined || before === text) return { project, learned: [] }
  const learned = findCorrections(before, text)
  const next = changeCue(project, id, (cue) => ({ ...cue, text }))
  return { project: learned.length ? { ...next, words: remember(project.words, learned) } : next, learned }
}

export const useWord = (project: Project, id: number, pair: Pair) =>
  changeCue(project, id, (cue) => ({ ...cue, text: applyPairs(cue.text, [pair]) }))

export const skipWord = (project: Project, id: number, from: string) =>
  changeCue(project, id, (cue) => ({ ...cue, skipped: [...cue.skipped, from] }))

/** Uses every waiting suggestion, or only those for the given old spellings. */
export function useWordEverywhere(project: Project, only?: readonly string[]): Project {
  return {
    ...project,
    cues: project.cues.map((cue) => {
      const pairs = findSuggestions(project.words, cue).filter((s) => !only || only.includes(s.from))
      return pairs.length ? { ...cue, text: applyPairs(cue.text, pairs) } : cue
    }),
  }
}

export function forgetWord(project: Project, from: string): Project {
  const words = new Map(project.words)
  words.delete(from)
  return { ...project, words }
}

/** The subtitle on screen at a time, and the last one that has started. */
export function cueAt(cues: readonly Cue[], time: number) {
  const showing = cues.find((cue) => cue.start <= time && time < cue.end)
  return { showing, latest: showing ?? cues.findLast((cue) => cue.start <= time) }
}
