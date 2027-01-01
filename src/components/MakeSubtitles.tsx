import { useEffect, useId, useRef, useState } from 'react'
import { FIELD } from '@/components/AddNames'
import { Button } from '@/components/ui/button'
import { HINTS, hintsFor, SPOKEN, spoken, toLines, toSrt, type HintLevel, type SpokenCode } from '@/core/speech'
import type { Books } from '@/core/series'
import { clock, cn, count } from '@/lib/utils'
import type { Progress, Trouble } from '@/platform/speech/messages'
import type { Heard, Platform, Speech } from '@/platform/types'

interface Props {
  platform: Platform
  speech: Speech
  file: File
  books: Books
  /** Lines that are open now and would be replaced. */
  replaces: number
  onMade(srt: string, code: SpokenCode): void
  onOpen(): void
  /** Undefined if there is nothing to go back to. */
  onClose?: () => void
}

const MB = 1_000_000
const size = (code: SpokenCode) => `${Math.round(spoken(code).bytes / MB)} MB`
const CODES = Object.keys(SPOKEN) as SpokenCode[]
const LEVELS: Record<HintLevel, string> = { normal: 'Normal', strong: 'Strong', off: 'Off' }

const TROUBLE: Record<Trouble | 'no speech', (code: SpokenCode) => string> = {
  offline: (code) => `The ${spoken(code).label} language pack could not be downloaded. Check your connection and try again.`,
  changed: () => 'The download was not the file it should be, so it was thrown away. Try again later.',
  'no sound': () => 'This file has no sound.',
  unreadable: () => 'This browser can’t read the sound in this file. Try Chrome or Edge, or an MP4, WebM, MP3 or WAV file.',
  memory: () => 'This device ran out of memory. Close other apps and tabs, try a shorter file, or use a computer.',
  broken: () => 'Making subtitles stopped unexpectedly. Try again, or use a computer if this is a phone.',
  'no speech': () => 'No speech was heard. Check the language, or whether the file has speech in it.',
}

/** "about 3 minutes left", once there is enough to go by. */
function left(done: number, total: number, seconds: number) {
  if (done < 20 || seconds < 3) return ''
  const more = ((total - done) * seconds) / done
  return more < 60 ? ', less than a minute left' : `, about ${count(Math.round(more / 60), 'minute')} left`
}

export function MakeSubtitles({ platform, speech, file, books, replaces, onMade, onOpen, onClose }: Props) {
  const [code, setCode] = useState<SpokenCode>(() => platform.spoken.load() ?? 'en')
  const [level, setLevel] = useState<HintLevel>(() => platform.hintLevel.load() ?? 'normal')
  const [saved, setSaved] = useState<boolean>()
  const [heard, setHeard] = useState<Heard | 'listening' | 'unsure'>()
  const [progress, setProgress] = useState<Progress>()
  const [trouble, setTrouble] = useState(speech.stoppedLastTime ? 'Last time, this page closed before the subtitles were done. If the device ran out of memory, try a shorter file or a computer.' : '')
  const job = useRef<AbortController>(undefined), began = useRef(0)
  const id = useId(), hints = hintsFor(books, code), { label, beta, otherScript } = spoken(code)

  useEffect(() => () => job.current?.abort(), [])
  useEffect(() => {
    let current = true
    setSaved(undefined)
    void speech.isSaved(code).then((is) => { if (current) setSaved(is) })
    return () => { current = false }
  }, [code, speech])

  /** Runs one job at a time. Starting another, cancelling or leaving stops the one before. */
  const start = async (work: (stop: AbortSignal) => Promise<void>) => {
    job.current?.abort()
    const mine = job.current = new AbortController()
    setTrouble('')
    try { await work(mine.signal) } catch (e) { if (!mine.signal.aborted) { console.warn(e); setTrouble(TROUBLE.broken(code)) } }
  }
  const choose = (next: SpokenCode) => { job.current?.abort(); setCode(next); platform.spoken.save(next); setHeard(undefined); setTrouble('') }
  const detect = () => start(async (stop) => {
    setHeard('listening')
    const found = await speech.detect(file, stop)
    if (typeof found === 'string') { setHeard(undefined); setTrouble(TROUBLE[found](code)) } else setHeard(found && found.sure >= 0.5 ? found : 'unsure')
  })
  const make = () => start(async (stop) => {
    setHeard(undefined)
    setProgress({ step: 'start' })
    began.current = 0
    try {
      const words = await speech.transcribe(file, { code, hints, strength: HINTS[level] }, stop, (now) => {
        if (now.step === 'listen') began.current ||= performance.now()
        setProgress(now)
      })
      if (typeof words === 'string') return setTrouble(TROUBLE[words](code))
      const lines = toLines(words, code)
      if (lines.length) onMade(toSrt(lines), code)
      else setTrouble(TROUBLE['no speech'](code))
    } finally {
      // After a cancel, the next job may already be showing its own progress.
      if (!stop.aborted) setProgress(undefined)
      void speech.isSaved(code).then(setSaved)
    }
  })
  const cancel = () => { job.current?.abort(); setProgress(undefined) }

  if (progress) {
    const part = progress.step === 'download' ? progress.loaded / progress.total : progress.step === 'listen' && progress.total ? Math.min(1, progress.done / progress.total) : 0
    const says = progress.step === 'download' ? `Downloading ${label}, ${Math.round(progress.loaded / MB)} of ${size(code)}`
      : progress.step === 'start' ? 'Getting ready'
        : `${clock(progress.done, false)} of ${clock(progress.total, false)}${left(progress.done, progress.total, (performance.now() - began.current) / 1000)}`
    return (
      <section aria-label="Make subtitles" className="m-auto w-full max-w-md p-6 text-center">
        <h2 className="text-[28px]">{progress.step === 'download' ? 'Downloading' : 'Listening'}</h2>
        <div role="progressbar" aria-label="Making subtitles" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(part * 100)} aria-valuetext={says}
          className="mt-6 h-2.5 overflow-hidden rounded-full border bg-card">
          <div className="h-full origin-left bg-primary transition-transform duration-300 motion-reduce:transition-none" style={{ transform: `scaleX(${part})` }} />
        </div>
        <p className="mt-3 tabular-nums">{says}</p>
        <p className="mt-3 line-clamp-2 min-h-12 break-words text-muted-foreground" lang={code}>{progress.step === 'listen' ? progress.heard : ''}</p>
        <Button variant="outline" autoFocus className="mt-4" onClick={cancel}>Cancel</Button>
      </section>
    )
  }

  const select = cn(FIELD, 'h-11 w-full')
  return (
    <section aria-label="Make subtitles" className="m-auto w-full max-w-md p-6">
      <h2 className="text-[28px]">Make subtitles</h2>
      <p className="mt-2 mb-5 break-words text-muted-foreground">From {file.name}. It stays on this device.</p>
      <p role="alert" className="font-medium text-destructive not-empty:mb-4">{trouble}</p>
      <label htmlFor={`${id}-language`} className="mb-1 block font-medium">Spoken language</label>
      <select id={`${id}-language`} className={select} value={code} onChange={(e) => choose(e.target.value as SpokenCode)}>
        {CODES.map((c) => <option key={c} value={c}>{spoken(c).label}{spoken(c).beta ? ' (beta: expect more fixes)' : ''}</option>)}
      </select>
      <div role="status" className="mt-1 flex min-h-11 flex-wrap items-center gap-x-2 text-sm">
        {heard === 'listening' ? 'Listening to the start…' : heard === 'unsure' ? 'Could not tell. Choose it yourself.'
          : heard ? (heard.code === code ? `Sounds like ${label}.` : <>Sounds like {spoken(heard.code).label}. <Button variant="outline" onClick={() => choose(heard.code)}>Use {spoken(heard.code).label}</Button></>)
            : <Button variant="ghost" className="px-0 text-sm underline underline-offset-4" onClick={() => void detect()}>Not sure? Get a suggestion</Button>}
      </div>
      <label htmlFor={`${id}-hints`} className="mt-3 mb-1 block font-medium">Listen for my names</label>
      <select id={`${id}-hints`} className={select} aria-describedby={`${id}-names`} value={level} onChange={(e) => { const next = e.target.value as HintLevel; setLevel(next); platform.hintLevel.save(next) }}>
        {(Object.keys(LEVELS) as HintLevel[]).map((l) => <option key={l} value={l}>{LEVELS[l]}</option>)}
      </select>
      <p id={`${id}-names`} className="mt-1 text-sm text-muted-foreground">
        {level === 'off' ? 'Your name book is only used afterwards, to suggest fixes.'
          : hints.length ? `Listens for ${count(hints.length, 'name')} from your name book.${level === 'strong' ? ' Strong can write a name that nobody said.' : ''}`
            : 'Your name book has no names to listen for yet.'}
      </p>
      {otherScript && <p className="mt-4 text-sm">Choose the language spoken most. English words in between can go missing, so check those lines.</p>}
      {platform.isPhone && <p className="mt-4 text-sm">On a phone, keep this page open. For a long video, a computer works better.</p>}
      <p className="mt-4 text-sm">{saved ? `${label}${beta ? ' (beta)' : ''} is saved on this device and works offline.` : saved === false ? `${label} needs one download of ${size(code)} from Hugging Face. After that it works offline.` : '\u00a0'}</p>
      {replaces > 0 && <p className="mt-4 text-sm">This replaces the {count(replaces, 'line')} open now. You can undo it.</p>}
      <div className="mt-5 flex flex-wrap gap-2">
        <Button onClick={() => void make()}>{saved === false ? `Download ${size(code)} and make subtitles` : 'Make subtitles'}</Button>
        {onClose ? <Button variant="outline" onClick={onClose}>Cancel</Button> : <Button variant="outline" onClick={onOpen}>Open subtitles</Button>}
      </div>
    </section>
  )
}
