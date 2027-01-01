import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CueRow } from '@/components/CueRow'
import { ExportMenu } from '@/components/ExportMenu'
import { Logo } from '@/components/Logo'
import { NameBookDialog } from '@/components/NameBookDialog'
import { NoticeBar } from '@/components/NoticeBar'
import { Player, type PlayerHandle } from '@/components/Player'
import { ReviewDialog } from '@/components/ReviewDialog'
import { ShortcutsDialog } from '@/components/ShortcutsDialog'
import { StartScreen } from '@/components/StartScreen'
import { Button } from '@/components/ui/button'
import { formatCsv, formatJson, parseCsv, parseJson, parsePasted } from '@/core/bookfile'
import type { Match } from '@/core/editor'
import type { Suggestion } from '@/core/memory'
import type { NameBook } from '@/core/names'
import { decodeText } from '@/core/srt'
import { formatSubtitles, type Format } from '@/core/subtitles'
import { useEditor } from '@/hooks/useEditor'
import { useShortcuts } from '@/hooks/useShortcuts'
import { useTheme } from '@/hooks/useTheme'
import { flyToNames } from '@/lib/flight'
import { cn, reducedMotion } from '@/lib/utils'
import type { FileKind, Platform } from '@/platform/types'
import sample from './sample.srt?raw'

const NONE: readonly Suggestion[] = []
const MEDIA = /\.(mp4|m4v|mov|mkv|webm|avi|mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i
const TEXT_LIMIT = 20_000_000
/** With fewer names than this, a reminder to back them up would only be in the way. */
const REMIND_FROM = 3

const row = (id: number) => document.getElementById(`cue-${id}`)
const focusText = (id: number) => row(id)?.querySelector<HTMLElement>('[data-text]')?.focus()

interface Props { platform: Platform; savedNames: NameBook; backedUp: boolean; storageBlocked: boolean }

export function App({ platform, savedNames, backedUp: savedBackedUp, storageBlocked }: Props) {
  const { project, notice, recent, suggestions, blocked, backedUp, actions } =
    useEditor(platform.names, savedNames, savedBackedUp, storageBlocked)
  const { cues, names, fileName } = project
  const [media, setMedia] = useState<{ name: string; url: string }>()
  const [activeId, setActiveId] = useState(0)
  const [editing, setEditing] = useState<{ id: number; at: number }>()
  const [dragging, setDragging] = useState(false)
  const [openedFiles, setOpenedFiles] = useState(0)
  const [help, setHelp] = useState(false)
  const [review, setReview] = useState<Match[]>()
  const [theme, toggleTheme] = useTheme(platform.theme)
  const player = useRef<PlayerHandle>(null)
  const isEditing = useRef(false)
  isEditing.current = editing !== undefined

  // Files

  const openText = useCallback((name: string, text: string) => {
    const opened = actions.open(name, text)
    if (opened) {
      setEditing(undefined)
      setActiveId(0)
      setOpenedFiles((n) => n + 1)
    }
    return opened
  }, [actions])

  const readFiles = useCallback(async (files: File[]) => {
    for (const file of files) {
      if (/^(video|audio)\//.test(file.type) || MEDIA.test(file.name)) {
        setMedia((old) => {
          if (old) URL.revokeObjectURL(old.url)
          return { name: file.name, url: URL.createObjectURL(file) }
        })
        actions.dismiss()
        continue
      }
      const text = file.size > TEXT_LIMIT ? '' : decodeText(new Uint8Array(await file.arrayBuffer()))
      if (/\.(json|csv)$/i.test(file.name)) {
        const list = /\.csv$/i.test(file.name) ? parseCsv(text) : parseJson(text)
        if (list?.length) actions.addNames(list)
        else actions.say('error', `No names found in ${file.name}. Choose a name book saved by Fix It Once, or a CSV file with a Name column.`, { aboutNames: true })
      } else if (!openText(file.name, text)) actions.say('error', `No subtitles found in ${file.name}. Check that it is an SRT or VTT file.`)
    }
  }, [actions, openText])

  const open = useCallback(async (kind: FileKind) => {
    const file = await platform.files.open(kind)
    if (file) await readFiles([file])
  }, [platform, readFiles])

  const backUp = useCallback(async (as: 'json' | 'csv' = 'json') => {
    await platform.files.save(`name-book.${as}`, as === 'csv' ? formatCsv(names) : formatJson(names))
    actions.markBackedUp()
  }, [actions, names, platform])

  const exportAs = useCallback(async (as: Format) => {
    if (!project.cues.length) return
    const name = `${project.fileName.replace(/\.(srt|vtt)$/i, '')}-fixed.${as}`
    await platform.files.save(name, formatSubtitles(project, as))
    actions.markExported()
    if (!backedUp && project.names.size >= REMIND_FROM)
      actions.say('info', `Exported ${name}. Your name book has changes that aren't backed up.`, { backUp: true })
  }, [actions, backedUp, platform, project])

  useEffect(() => {
    const over = (e: DragEvent) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); setDragging(true) } }
    const leave = (e: DragEvent) => { if (!e.relatedTarget) setDragging(false) }
    const drop = (e: DragEvent) => {
      if (!e.dataTransfer?.files.length) return
      e.preventDefault()
      setDragging(false)
      void readFiles([...e.dataTransfer.files])
    }
    const leaving = (e: BeforeUnloadEvent) => { if (actions.hasUnsavedEdits()) e.preventDefault() }
    addEventListener('dragover', over)
    addEventListener('dragleave', leave)
    addEventListener('drop', drop)
    addEventListener('beforeunload', leaving)
    return () => {
      removeEventListener('dragover', over)
      removeEventListener('dragleave', leave)
      removeEventListener('drop', drop)
      removeEventListener('beforeunload', leaving)
    }
  }, [actions, readFiles])

  // Lines

  const activeIndex = Math.max(0, cues.findIndex((cue) => cue.id === activeId))
  const active = cues[activeIndex]
  const select = useCallback((id: number) => {
    setActiveId(id)
    const cue = cues.find((c) => c.id === id)
    if (cue) player.current?.goTo(cue)
  }, [cues])
  const edit = useCallback((id: number, at: number) => {
    player.current?.pause()
    setEditing({ id, at })
  }, [])
  const closeEdit = useCallback((id: number, keepFocus: boolean) => {
    // Another line may already have been opened by the click that ended this edit.
    setEditing((now) => (now?.id === id ? undefined : now))
    if (keepFocus) requestAnimationFrame(() => focusText(id))
  }, [])
  const save = useCallback((id: number, text: string, keepFocus: boolean) => {
    actions.edit(id, text)
    closeEdit(id, keepFocus)
  }, [actions, closeEdit])
  const cancel = useCallback((id: number) => closeEdit(id, true), [closeEdit])
  const move = useCallback((id: number, by: 1 | -1) => {
    const next = cues[cues.findIndex((cue) => cue.id === id) + by]
    if (next) focusText(next.id)
  }, [cues])

  // After a suggestion is dealt with, its button is gone, so focus moves to the line's next one or its text.
  const refocus = (id: number) => requestAnimationFrame(() => {
    if (document.activeElement === document.body) (row(id)?.querySelector<HTMLElement>('[data-use]') ?? row(id)?.querySelector<HTMLElement>('[data-text]'))?.focus()
  })
  const use = useCallback((id: number, suggestion: Suggestion) => { actions.use(id, suggestion); refocus(id) }, [actions])
  const skip = useCallback((id: number, from: string) => { actions.skip(id, from); refocus(id) }, [actions])

  const waiting = useMemo(() => [...suggestions.keys()], [suggestions])
  const order = useMemo(() => new Map(waiting.map((id, i) => [id, i])), [waiting])
  const nextSuggestion = (by: 1 | -1) => {
    const at = (id: number) => cues.findIndex((cue) => cue.id === id)
    const ahead = by > 0 ? waiting.filter((id) => at(id) > activeIndex) : waiting.filter((id) => at(id) < activeIndex).reverse()
    const target = ahead[0] ?? (by > 0 ? waiting[0] : waiting.at(-1))
    if (target !== undefined) focusText(target)
  }

  // Once a name has no matches left, the bar offers whatever else is waiting.
  const offered = useMemo((): { matches: Match[]; names?: string[] } => {
    const offer = notice?.offer
    if (!offer) return { matches: [] }
    const all = cues.flatMap((cue) => (suggestions.get(cue.id) ?? []).map((suggestion) => ({ cue, suggestion })))
    const some = offer === 'all' ? [] : all.filter(({ suggestion }) => offer.includes(suggestion.name))
    return some.length && offer !== 'all' ? { matches: some, names: offer } : { matches: all }
  }, [cues, notice, suggestions])
  const approve = (approved: Match[]) => {
    setReview(undefined)
    actions.useMatches(approved)
    requestAnimationFrame(() => document.getElementById('undo')?.focus())
  }

  const hasSuggestion = useCallback((id: number) => suggestions.has(id), [suggestions])
  const followLine = useCallback((id: number) => {
    setActiveId(id)
    if (!isEditing.current) row(id)?.scrollIntoView({ block: 'nearest', behavior: reducedMotion() ? 'auto' : 'smooth' })
  }, [])

  useEffect(() => { document.title = fileName ? `${fileName} - Fix It Once` : 'Fix It Once' }, [fileName])

  // Show the first line of a file that was just opened.
  useEffect(() => { if (openedFiles) player.current?.showFirst() }, [openedFiles])

  useEffect(() => {
    if (recent?.kind === 'learned') flyToNames()
  }, [recent])

  useShortcuts({
    open: () => void open('any'),
    export: () => void exportAs(project.format),
    undo: actions.undo,
    play: () => player.current?.toggle(),
    help: () => setHelp(true),
    next: () => nextSuggestion(1),
    previous: () => nextSuggestion(-1),
    use: () => { const s = active && suggestions.get(active.id)?.[0]; if (s) use(active.id, s) },
    skip: () => { const s = active && suggestions.get(active.id)?.[0]; if (s) skip(active.id, s.from) },
  })

  const started = cues.length > 0 || media !== undefined
  const header = (
    <header className="flex flex-wrap items-center gap-2 px-4 py-3 max-sm:gap-1 max-sm:px-3 max-sm:[&_button]:px-2 max-[25rem]:[&_button]:px-1.5 lg:px-8 lg:py-4">
      <div className="max-2xl:mr-auto"><Logo /></div>
      <span className="min-w-0 flex-1 truncate px-2 text-muted-foreground max-2xl:hidden" title={fileName}>{fileName}</span>
      <Button variant="ghost" className="px-2 max-xl:hidden" onClick={() => setHelp(true)}>Shortcuts</Button>
      <Button variant="ghost" size="icon" className={cn(started && 'max-[25rem]:hidden')} aria-label={theme === 'dark' ? 'Use light colours' : 'Use dark colours'} onClick={toggleTheme}>
        <svg aria-hidden viewBox="0 0 20 20" className="size-5"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M10 2.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" /></svg>
      </Button>
      {started && <Button variant="outline" onClick={() => void open('any')}><span>Open<span className="max-sm:sr-only"> file</span></span></Button>}
      <NameBookDialog names={names} backedUp={backedUp} message={notice?.aboutNames ? notice.text : undefined}
        onSave={actions.saveName} onDelete={actions.deleteName} onAdd={(pasted) => actions.addNames(parsePasted(pasted))}
        onImport={() => void open('names')} onExport={(as) => void backUp(as)} />
      {cues.length > 0 && <ExportMenu format={project.format} onExport={(as) => void exportAs(as)} />}
    </header>
  )
  const storageWarning = blocked && (
    <p role="alert" className="mx-4 mb-2 rounded-[10px] border border-destructive px-4 py-2 lg:mx-8">
      This browser is blocking storage, so your name book will be lost when you close the page. Back it up to keep it.
    </p>
  )

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      {started ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(380px,44fr)_minmax(0,56fr)] lg:grid-rows-1">
          <Player ref={player} cues={cues} format={project.format} hasSuggestion={hasSuggestion} mediaUrl={media?.url} onLine={followLine}
            onAddMedia={() => void open('any')}
            onMediaError={() => actions.say('error', `This browser can't play ${media?.name ?? 'that file'}. You can still edit the subtitles.`)} />
          <main className="relative flex min-h-0 min-w-0 flex-col">
            {header}
            {storageWarning}
            {cues.length ? (
              <ol aria-label="Subtitles" className="min-h-0 flex-1 overflow-y-auto px-2 pt-2 pb-36 lg:px-5">
                {cues.map((cue) => (
                  <CueRow key={cue.id} cue={cue} suggestions={suggestions.get(cue.id) ?? NONE} order={order.get(cue.id) ?? 0}
                    recent={recent?.ids.has(cue.id) ? recent : undefined} active={cue === active}
                    editingAt={editing?.id === cue.id ? editing.at : undefined}
                    onSelect={select} onEdit={edit} onSave={save} onCancel={cancel} onMove={move} onUse={use} onSkip={skip} />
                ))}
              </ol>
            ) : (
              <div className="m-auto max-w-sm p-6 text-center">
                <h2 className="text-[28px]">Now add its subtitles</h2>
                <p className="mt-3 mb-6 break-words text-muted-foreground">{media?.name} is ready. Open the SRT or VTT file that goes with it.</p>
                <Button onClick={() => void open('subtitles')}>Open subtitles</Button>
              </div>
            )}
            <NoticeBar notice={notice} matches={offered.matches.length} names={offered.names} onFix={() => setReview(offered.matches)} onBackUp={() => { void backUp(); actions.dismiss() }} onUndo={actions.undo} onDismiss={actions.dismiss} />
          </main>
        </div>
      ) : (
        <>
          {header}
          {storageWarning}
          <StartScreen names={names.size} remind={!backedUp && names.size >= REMIND_FROM} message={notice?.aboutNames && notice.kind === 'info' ? notice.text : undefined}
            onAdd={(pasted) => actions.addNames(parsePasted(pasted))} onBackUp={() => void backUp()}
            error={notice?.kind === 'error' ? notice.text : undefined} onOpen={() => void open('any')}
            onSample={() => openText('sample.srt', sample)} />
        </>
      )}
      <ReviewDialog matches={review} onApprove={approve} onClose={() => setReview(undefined)} />
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
      <div className={cn('pointer-events-none absolute inset-3 z-50 hidden items-center justify-center rounded-2xl border-4 border-ring bg-background/90', dragging && 'flex')}>
        <p className="font-heading text-4xl font-extrabold">Drop to open</p>
      </div>
    </div>
  )
}
