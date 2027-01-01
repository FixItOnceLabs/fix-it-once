import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CueRow } from '@/components/CueRow'
import { ExportMenu } from '@/components/ExportMenu'
import { Logo } from '@/components/Logo'
import { MakeSubtitles } from '@/components/MakeSubtitles'
import { InstallHint } from '@/components/InstallHint'
import { NameBookDialog } from '@/components/NameBookDialog'
import { NoticeBar } from '@/components/NoticeBar'
import { Player, type PlayerHandle } from '@/components/Player'
import { ReviewDialog } from '@/components/ReviewDialog'
import { SampleGuide } from '@/components/SampleGuide'
import { SeriesPicker } from '@/components/SeriesPicker'
import { ShortcutsDialog } from '@/components/ShortcutsDialog'
import { StartScreen } from '@/components/StartScreen'
import { TimingPanel, type Shift } from '@/components/TimingPanel'
import { Button } from '@/components/ui/button'
import { formatCsv, formatJson, parseCsv, parseJson, parsePasted } from '@/core/bookfile'
import type { Match } from '@/core/editor'
import type { Suggestion } from '@/core/memory'
import { fold } from '@/core/names'
import { TOPICS, type TopicId } from '@/core/samples'
import { SAMPLE, type Books } from '@/core/series'
import { mixesEnglish, spoken, type SpokenCode } from '@/core/speech'
import { decodeText } from '@/core/srt'
import { formatSubtitles, type Format } from '@/core/subtitles'
import { earliestShift, shiftCues } from '@/core/timing'
import { useEditor } from '@/hooks/useEditor'
import { useShortcuts } from '@/hooks/useShortcuts'
import { useTheme } from '@/hooks/useTheme'
import { flyToNames } from '@/lib/flight'
import { cn, count, reducedMotion } from '@/lib/utils'
import type { FileKind, Platform } from '@/platform/types'

const NONE: readonly Suggestion[] = []
const MEDIA = /\.(mp4|m4v|mov|mkv|webm|avi|mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i
const TEXT_LIMIT = 20_000_000
/** With fewer names than this, a reminder to back them up would only be in the way. */
const REMIND_FROM = 3

const row = (id: number) => document.getElementById(`cue-${id}`)
const focusText = (id: number) => row(id)?.querySelector<HTMLElement>('[data-text]')?.focus()

interface Props { platform: Platform; savedBooks: Books; backedUp: boolean; storageBlocked: boolean }

export function App({ platform, savedBooks, backedUp: savedBackedUp, storageBlocked }: Props) {
  const { project, names, own, notice, recent, suggestions, blocked, backedUp, actions } =
    useEditor(platform.names, savedBooks, savedBackedUp, storageBlocked)
  const { cues, fileName, series, current } = project
  const [media, setMedia] = useState<{ name: string; url: string; file: File }>()
  const [making, setMaking] = useState(false)
  /** The subtitles that were made here, and the language they were made in. */
  const [made, setMade] = useState<{ fileName: string; code: SpokenCode }>()
  const [activeId, setActiveId] = useState(0)
  const [editing, setEditing] = useState<{ id: number; at: number }>()
  const [dragging, setDragging] = useState(false)
  const [openedFiles, setOpenedFiles] = useState(0)
  const [help, setHelp] = useState(false)
  const [shift, setShift] = useState<Shift>()
  const [topic, setTopic] = useState(() => platform.topic.load())
  // Someone who already has names has found their way around.
  const [asking, setAsking] = useState(!topic && !savedBooks.names.size && !savedBooks.series.size)
  const [review, setReview] = useState<Match[]>()
  const [theme, toggleTheme] = useTheme(platform.theme)
  const player = useRef<PlayerHandle>(null)
  const isEditing = useRef(false)
  isEditing.current = editing !== undefined

  // Files

  const startFile = useCallback(() => {
    setEditing(undefined)
    setShift(undefined)
    setMaking(false)
    setMade(undefined)
    setActiveId(0)
    setOpenedFiles((n) => n + 1)
  }, [])
  const openText = useCallback((name: string, text: string) => {
    const opened = actions.open(name, text)
    if (opened) startFile()
    return opened
  }, [actions, startFile])
  const openSample = (which: TopicId, part: 0 | 1) => { actions.openSample(which, part); startFile() }

  const readFiles = useCallback(async (files: File[]) => {
    for (const file of files) {
      if (/^(video|audio)\//.test(file.type) || MEDIA.test(file.name)) {
        setMedia((old) => {
          if (old) URL.revokeObjectURL(old.url)
          return { name: file.name, url: URL.createObjectURL(file), file }
        })
        actions.dismiss()
        continue
      }
      const text = file.size > TEXT_LIMIT ? '' : decodeText(new Uint8Array(await file.arrayBuffer()))
      if (/\.(json|csv)$/i.test(file.name)) {
        const lists = /\.csv$/i.test(file.name) ? parseCsv(text) : parseJson(text)
        if (lists?.names.length || lists?.series?.size) actions.addNames(lists)
        else actions.say('error', `No names found in ${file.name}. Choose a name book saved by Fix It Once, or a CSV file with a Name column.`, { aboutNames: true })
      } else if (!openText(file.name, text)) actions.say('error', `No subtitles found in ${file.name}. Check that it is an SRT or VTT file.`)
    }
  }, [actions, openText])

  const takeMade = (srt: string, code: SpokenCode) => {
    const name = `${media?.name.replace(/\.[^.]+$/, '') ?? 'subtitles'}.srt`
    if (!actions.open(name, srt, true)) return
    startFile()
    setMade({ fileName: name, code })
  }

  const open = useCallback(async (kind: FileKind) => {
    const file = await platform.files.open(kind)
    if (file) await readFiles([file])
  }, [platform, readFiles])

  const backUp = useCallback(async (as: 'json' | 'csv' = 'json') => {
    if (await platform.files.save(`name-book.${as}`, as === 'csv' ? formatCsv(project) : formatJson(project))) actions.markBackedUp()
  }, [actions, platform, project])
  // Where names can be deleted by the browser, even one is worth a reminder.
  const saved = project.names.size + [...series].reduce((sum, [name, book]) => sum + (name === SAMPLE ? 0 : book.size), 0)
  const remind = !backedUp && saved >= (platform.names.mayExpire ? 1 : REMIND_FROM)

  const exportAs = useCallback(async (as: Format) => {
    if (!project.cues.length) return
    const name = `${project.fileName.replace(/\.(srt|vtt)$/i, '')}-fixed.${as}`
    if (!(await platform.files.save(name, formatSubtitles(project, as)))) return
    actions.markExported()
    if (remind)
      actions.say('info', `Exported ${name}. Your name book has changes that aren't backed up.`, { backUp: true })
  }, [actions, platform, project, remind])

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

  // While timings are being shifted, the video and the times beside the lines show the result.
  const earliest = useMemo(() => (shift ? earliestShift(cues, shift.fromId) : 0), [cues, shift?.fromId, shift === undefined])
  const shown = useMemo(() => {
    const moved = shift ? shiftCues(cues, Math.max(earliest, shift.ms), shift.fromId) : cues
    return moved === cues ? cues : moved.map((cue, i) => (cue === cues[i] ? cue : { ...cue, text: cues[i]!.text }))
  }, [cues, earliest, shift])
  // Where English words were mixed in, some may be missing, and only a person can tell.
  const mixed = useMemo(() => (made && made.fileName === fileName && spoken(made.code).otherScript ? cues.filter((cue) => mixesEnglish(cue.text)).map((cue) => cue.id) : []), [cues, fileName, made])
  const openShift = () => { setEditing(undefined); actions.dismiss(); setShift({ ms: 0 }) }
  const applyShift = () => { if (shift) actions.shift(shift.ms, shift.fromId); setShift(undefined) }

  const activeIndex = Math.max(0, cues.findIndex((cue) => cue.id === activeId))
  const active = cues[activeIndex]
  const select = useCallback((id: number) => {
    setActiveId(id)
    const cue = shown.find((c) => c.id === id)
    if (cue) player.current?.goTo(cue)
    // Choosing another line moves where the shift starts. Playing the video doesn't.
    setShift((now) => (now?.fromId === undefined ? now : { ...now, fromId: id }))
  }, [shown])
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

  const nextMixed = () => {
    const next = mixed.find((id) => cues.findIndex((cue) => cue.id === id) > activeIndex) ?? mixed[0]
    if (next !== undefined) { select(next); focusText(next) }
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
    <header className="z-10 flex flex-wrap bg-background max-lg:sticky max-lg:top-0 short:static items-center gap-2 px-4 py-3 max-sm:gap-1 max-sm:px-3 max-sm:[&_button]:px-2 max-[25rem]:[&_button]:px-1.5 short:gap-1 short:px-3 short:py-2 short:[&_button]:px-2 lg:px-8 lg:py-4">
      <div className="max-2xl:mr-auto"><Logo /></div>
      <span className="min-w-0 flex-1 truncate px-2 text-muted-foreground max-2xl:hidden" title={fileName}>{fileName}</span>
      <Button variant="ghost" className="px-2 max-xl:hidden" onClick={() => setHelp(true)}>Shortcuts</Button>
      <Button variant="ghost" size="icon" className={cn(started && 'max-[25rem]:hidden')} aria-label={theme === 'dark' ? 'Use light colours' : 'Use dark colours'} onClick={toggleTheme}>
        <svg aria-hidden viewBox="0 0 20 20" className="size-5"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M10 2.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" /></svg>
      </Button>
      {started && <Button variant="outline" onClick={() => void open('any')}><span>Open<span className="max-sm:sr-only short:sr-only"> file</span></span></Button>}
      <NameBookDialog names={names} own={own} series={current} mayExpire={platform.names.mayExpire} backedUp={backedUp} message={notice?.aboutNames ? notice.text : undefined}
        onSave={actions.saveName} onDelete={actions.deleteName} onDeleteSeries={() => actions.deleteSeries(current)} onAdd={(pasted) => actions.addNames({ names: parsePasted(pasted) })}
        onImport={() => void open('names')} onExport={(as) => void backUp(as)} />
      {cues.length > 0 && <ExportMenu format={project.format} onExport={(as) => void exportAs(as)} />}
    </header>
  )
  const picker = <SeriesPicker className="min-w-52 flex-1 sm:max-w-72" series={[...series.keys()]} current={current} onChoose={actions.openSeries} />
  // The sample's own file names say which one is open.
  const sampleTopic = current === SAMPLE ? (Object.keys(TOPICS) as TopicId[]).find((id) => TOPICS[id].files.some(([name]) => name === fileName)) : undefined
  const samplePart = sampleTopic && TOPICS[sampleTopic].files[1]?.[0] === fileName ? 1 : 0
  const storageWarning = blocked && (
    <p role="alert" className="mx-4 mb-2 rounded-[10px] border border-destructive px-4 py-2 lg:mx-8">
      This browser isn't saving your name book, so it will be lost when you close the page. Back it up to keep it.
    </p>
  )

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      {started ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] short:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] short:grid-rows-1 lg:grid-cols-[minmax(380px,44fr)_minmax(0,56fr)] lg:grid-rows-1">
          <Player ref={player} cues={shown} format={project.format} hasSuggestion={hasSuggestion} mediaUrl={media?.url} onLine={followLine}
            onAddMedia={() => void open('any')}
            onMediaError={() => actions.say('error', `This browser can't play ${media?.name ?? 'that file'}. You can still edit the subtitles.`)} />
          <main className="relative flex min-h-0 min-w-0 flex-col">
            <div className="flex min-h-0 flex-1 flex-col max-lg:scroll-pt-20 max-lg:overflow-y-auto">
              {header}
              {storageWarning}
              {cues.length > 0 && !making && (
                <div className="flex flex-wrap items-center gap-2 px-3 pb-2 lg:px-8">
                  {picker}
                  <Button variant="outline" aria-expanded={shift !== undefined} onClick={() => (shift ? setShift(undefined) : openShift())}>Shift timings</Button>
                  {media && platform.speech && <Button variant="outline" onClick={() => { setShift(undefined); setEditing(undefined); actions.dismiss(); setMaking(true) }}>Make subtitles</Button>}
                </div>
              )}
              {sampleTopic && !shift && <SampleGuide topic={sampleTopic} part={samplePart} fixed={own?.get(TOPICS[sampleTopic].right)?.wrong.includes(fold(TOPICS[sampleTopic].wrong)) ?? false}
                onNext={() => openSample(sampleTopic, 1)} onOpen={() => void open('any')} />}
              {shift && active && <TimingPanel shift={shift} selected={active} fromStart={cues.find((cue) => cue.id === shift.fromId)?.start} earliest={earliest}
                onChange={setShift} onApply={applyShift} onClose={() => setShift(undefined)} />}
              {mixed.length > 0 && !making && (
                <div className="mx-3 mb-2 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border bg-card px-4 py-2 lg:mx-8">
                  <p className="min-w-48 flex-1 text-sm">{count(mixed.length, 'line has', 'lines have')} English words in {mixed.length === 1 ? 'it' : 'them'}. Some may be missing, so listen to {mixed.length === 1 ? 'it' : 'these'} again.</p>
                  <Button variant="outline" onClick={nextMixed}>Next one</Button>
                </div>
              )}
              {media && platform.speech && (making || !cues.length) ? (
                <MakeSubtitles key={media.url} platform={platform} speech={platform.speech} file={media.file} books={project} replaces={cues.length}
                  onMade={takeMade} onOpen={() => void open('subtitles')} onClose={cues.length ? () => setMaking(false) : undefined} />
              ) : cues.length ? (
                <ol aria-label="Subtitles" className="px-2 pt-2 max-lg:pb-4 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:px-5 lg:pb-36">
                  {shown.map((cue, i) => (
                    <CueRow key={cue.id} cue={cue} suggestions={suggestions.get(cue.id) ?? NONE} order={order.get(cue.id) ?? 0}
                      recent={recent?.ids.has(cue.id) ? recent : undefined} active={i === activeIndex}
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
            </div>
            <NoticeBar notice={notice} matches={offered.matches.length} names={offered.names} onFix={() => setReview(offered.matches)} onBackUp={() => { void backUp(); actions.dismiss() }} onUndo={actions.undo} onDismiss={actions.dismiss} />
          </main>
        </div>
      ) : (
        <>
          {header}
          {storageWarning}
          <StartScreen canListen={platform.speech !== undefined} topic={topic} asking={asking} onAsk={() => setAsking(true)}
            onTopic={(chosen) => { setAsking(false); setTopic(chosen); platform.topic.save(chosen) }}
            series={picker} install={<InstallHint install={platform.install} hasNames={saved > 0} />}
            names={names.size} remind={remind} mayExpire={platform.names.mayExpire} message={notice?.aboutNames && notice.kind === 'info' ? notice.text : undefined}
            onAdd={(pasted) => actions.addNames({ names: parsePasted(pasted) })} onBackUp={() => void backUp()}
            error={notice?.kind === 'error' ? notice.text : undefined} onOpen={() => void open('any')}
            onSample={() => openSample(topic ?? 'videos', 0)} />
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
