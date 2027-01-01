import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CueRow } from '@/components/CueRow'
import { Logo } from '@/components/Logo'
import { NoticeBar } from '@/components/NoticeBar'
import { Player, type PlayerHandle } from '@/components/Player'
import { ShortcutsDialog } from '@/components/ShortcutsDialog'
import { StartScreen } from '@/components/StartScreen'
import { Button } from '@/components/ui/button'
import { WordsDialog } from '@/components/WordsDialog'
import type { Pair, Suggestion, Words } from '@/core/memory'
import { decodeText, formatSrt } from '@/core/srt'
import { formatWordList, parseWordList } from '@/core/wordlist'
import { useEditor } from '@/hooks/useEditor'
import { useShortcuts } from '@/hooks/useShortcuts'
import { useTheme } from '@/hooks/useTheme'
import { flyToWords } from '@/lib/flight'
import { cn, reducedMotion } from '@/lib/utils'
import type { FileKind, Platform } from '@/platform/types'
import sample from './sample.srt?raw'

const NONE: readonly Suggestion[] = []
const MEDIA = /\.(mp4|m4v|mov|mkv|webm|avi|mp3|m4a|aac|wav|ogg|oga|opus|flac)$/i
const TEXT_LIMIT = 20_000_000

const row = (id: number) => document.getElementById(`cue-${id}`)
const focusText = (id: number) => row(id)?.querySelector<HTMLElement>('[data-text]')?.focus()

interface Props { platform: Platform; savedWords: Words; storageBlocked: boolean }

export function App({ platform, savedWords, storageBlocked }: Props) {
  const { project, notice, recent, suggestions, blocked, actions } = useEditor(platform.words, savedWords, storageBlocked)
  const { cues, words, fileName } = project
  const [media, setMedia] = useState<{ name: string; url: string }>()
  const [activeId, setActiveId] = useState(0)
  const [editing, setEditing] = useState<{ id: number; at: number }>()
  const [dragging, setDragging] = useState(false)
  const [openedFiles, setOpenedFiles] = useState(0)
  const [help, setHelp] = useState(false)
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
      if (/\.json$/i.test(file.name)) {
        const list = parseWordList(text)
        if (list) actions.importWords(list)
        else actions.say('error', `${file.name} isn't a Fix It Once word list.`, true)
      } else if (!openText(file.name, text)) actions.say('error', `No subtitles found in ${file.name}. Check that it is an SRT file.`)
    }
  }, [actions, openText])

  const open = useCallback(async (kind: FileKind) => {
    const file = await platform.files.open(kind)
    if (file) await readFiles([file])
  }, [platform, readFiles])

  const exportSrt = useCallback(async () => {
    if (!project.cues.length) return
    await platform.files.save(`${project.fileName.replace(/\.srt$/i, '')}-fixed.srt`, formatSrt(project.cues))
    actions.markExported()
  }, [actions, platform, project])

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
  const use = useCallback((id: number, pair: Pair) => { actions.use(id, pair); refocus(id) }, [actions])
  const skip = useCallback((id: number, from: string) => { actions.skip(id, from); refocus(id) }, [actions])

  const waiting = useMemo(() => [...suggestions.keys()], [suggestions])
  const order = useMemo(() => new Map(waiting.map((id, i) => [id, i])), [waiting])
  const nextSuggestion = (by: 1 | -1) => {
    const at = (id: number) => cues.findIndex((cue) => cue.id === id)
    const ahead = by > 0 ? waiting.filter((id) => at(id) > activeIndex) : waiting.filter((id) => at(id) < activeIndex).reverse()
    const target = ahead[0] ?? (by > 0 ? waiting[0] : waiting.at(-1))
    if (target !== undefined) focusText(target)
  }

  const offer = notice?.offer
  const offered = useMemo(() => !offer ? 0 : offer === 'all' ? suggestions.size
    : [...suggestions.values()].filter((list) => list.some((s) => offer.includes(s.from))).length, [offer, suggestions])
  const fixOffered = () => {
    if (!offer) return
    actions.useEverywhere(offer)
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
    if (recent?.kind === 'learned') flyToWords()
  }, [recent])

  useShortcuts({
    open: () => void open('any'),
    export: () => void exportSrt(),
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
    <header className="flex flex-wrap items-center gap-2 px-4 py-3 max-sm:gap-1 max-sm:px-3 max-sm:[&_button]:px-2 lg:px-8 lg:py-4">
      <div className="max-2xl:mr-auto"><Logo /></div>
      <span className="min-w-0 flex-1 truncate px-2 text-muted-foreground max-2xl:hidden" title={fileName}>{fileName}</span>
      <Button variant="ghost" className="px-2 max-xl:hidden" onClick={() => setHelp(true)}>Shortcuts</Button>
      <Button variant="ghost" size="icon" aria-label={theme === 'dark' ? 'Use light colours' : 'Use dark colours'} onClick={toggleTheme}>
        <svg aria-hidden viewBox="0 0 20 20" className="size-5"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M10 2.5a7.5 7.5 0 0 1 0 15z" fill="currentColor" /></svg>
      </Button>
      {started && <Button variant="outline" onClick={() => void open('any')}><span>Open<span className="max-sm:sr-only"> file</span></span></Button>}
      <WordsDialog words={words} message={notice?.aboutWords ? notice.text : undefined} onForget={actions.forget} onImport={() => void open('wordList')}
        onExport={() => void platform.files.save('fix-it-once-words.json', formatWordList(words))} />
      {cues.length > 0 && <Button onClick={() => void exportSrt()}><span>Export<span className="max-sm:sr-only"> SRT</span></span></Button>}
    </header>
  )
  const storageWarning = blocked && (
    <p role="alert" className="mx-4 mb-2 rounded-[10px] border border-destructive px-4 py-2 lg:mx-8">
      This browser is blocking storage, so your words will be lost when you close the page. Export the list to keep them.
    </p>
  )

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden">
      {started ? (
        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)] grid-rows-[auto_minmax(0,1fr)] lg:grid-cols-[minmax(380px,44fr)_minmax(0,56fr)] lg:grid-rows-1">
          <Player ref={player} cues={cues} hasSuggestion={hasSuggestion} mediaUrl={media?.url} onLine={followLine}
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
                <p className="mt-3 mb-6 break-words text-muted-foreground">{media?.name} is ready. Open the SRT file that goes with it.</p>
                <Button onClick={() => void open('srt')}>Open SRT</Button>
              </div>
            )}
            <NoticeBar notice={notice} lines={offered} onFix={fixOffered} onUndo={actions.undo} onDismiss={actions.dismiss} />
          </main>
        </div>
      ) : (
        <>
          {header}
          {storageWarning}
          <StartScreen error={notice?.kind === 'error' ? notice.text : undefined} onOpen={() => void open('any')}
            onSample={() => openText('sample.srt', sample)} />
        </>
      )}
      <ShortcutsDialog open={help} onOpenChange={setHelp} />
      <div className={cn('pointer-events-none absolute inset-3 z-50 hidden items-center justify-center rounded-2xl border-4 border-ring bg-background/90', dragging && 'flex')}>
        <p className="font-heading text-4xl font-extrabold">Drop to open</p>
      </div>
    </div>
  )
}
