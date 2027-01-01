import { useEffect, useImperativeHandle, useMemo, useRef, useState, type Ref } from 'react'
import { Button } from '@/components/ui/button'
import { cueAt } from '@/core/editor'
import { TAG, type Cue } from '@/core/srt'
import type { Format } from '@/core/subtitles'
import { decodeEntities } from '@/core/vtt'
import { clock } from '@/lib/utils'

export interface PlayerHandle {
  /** Goes to a line, unless it is already showing. */
  goTo(cue: Cue): void
  showFirst(): void
  pause(): void
  toggle(): void
}

interface Props {
  ref: Ref<PlayerHandle>
  cues: readonly Cue[]
  format: Format
  hasSuggestion(id: number): boolean
  mediaUrl?: string
  onLine(id: number): void
  onMediaError(): void
  onAddMedia(): void
}

const BARS = 72

export function Player({ ref, cues, format, hasSuggestion, mediaUrl, onLine, onMediaError, onAddMedia }: Props) {
  const media = useRef<HTMLVideoElement>(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [mediaLength, setMediaLength] = useState(0)
  const [hasPicture, setHasPicture] = useState(false)
  const now = useRef(0)

  const length = mediaUrl && mediaLength ? mediaLength : cues.reduce((end, cue) => Math.max(end, cue.end), 0)
  const { showing } = cueAt(cues, time)

  const seek = (to: number) => {
    now.current = to
    setTime(to)
    if (media.current) media.current.currentTime = to
  }
  const toggle = () => {
    if (!length) return
    if (now.current >= length - 0.05) seek(0)
    if (!media.current) setPlaying(!playing)
    else if (media.current.paused) void media.current.play().catch(() => {})
    else media.current.pause()
  }

  useImperativeHandle(ref, () => ({
    goTo(cue) { if (now.current < cue.start || now.current >= cue.end) seek(cue.start) },
    showFirst() { seek(cues[0]?.start ?? 0) },
    pause() { if (media.current) media.current.pause(); else setPlaying(false) },
    toggle,
  }))

  useEffect(() => {
    setPlaying(false)
    setMediaLength(0)
    setHasPicture(false)
  }, [mediaUrl])

  // Without a video, a plain clock runs so the timing can still be checked.
  useEffect(() => {
    if (!playing) return
    let frame = 0, last = performance.now(), line: number | undefined
    const tick = (at: number) => {
      const next = media.current ? media.current.currentTime : now.current + (at - last) / 1000
      last = at
      now.current = Math.min(next, length)
      setTime(now.current)
      const { latest } = cueAt(cues, now.current)
      if (latest && latest.id !== line) onLine((line = latest.id))
      if (!media.current && now.current >= length) setPlaying(false)
      else frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, length, cues, onLine])

  const bars = useMemo(() => Array.from({ length: BARS }, (_, i) => {
    const from = (i / BARS) * length, to = ((i + 1) / BARS) * length
    const here = cues.filter((cue) => cue.start < to && cue.end > from)
    const pace = Math.max(0, ...here.map((cue) => cue.text.length / Math.max(0.5, cue.end - cue.start)))
    return { from, height: here.length ? 12 + Math.min(1, pace / 20) * 40 : 4, marked: here.some((cue) => hasSuggestion(cue.id)) }
  }), [cues, hasSuggestion, length])

  const plain = showing?.text.replace(TAG, '')
  const caption = plain && format === 'vtt' ? decodeEntities(plain) : plain
  return (
    <section aria-label="Player" className="flex min-h-0 flex-col justify-center gap-3 bg-stage p-3 text-stage-foreground lg:gap-5 lg:p-7">
      <div className="relative flex min-h-24 items-center justify-center overflow-hidden rounded-[14px] bg-black/40 max-lg:h-[24dvh] short:h-auto short:flex-1 lg:aspect-video">
        {mediaUrl && (
          <video
            ref={media}
            src={mediaUrl}
            playsInline
            className={hasPicture ? 'size-full object-contain' : 'hidden'}
            onLoadedMetadata={(e) => {
              setMediaLength(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0)
              setHasPicture(e.currentTarget.videoWidth > 0)
              e.currentTarget.currentTime = now.current
            }}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onSeeked={(e) => { now.current = e.currentTarget.currentTime; setTime(now.current) }}
            onError={onMediaError}
          />
        )}
        {caption && (
          <p data-caption className={hasPicture
            ? 'absolute inset-x-4 bottom-4 mx-auto w-fit rounded-md bg-stage/90 px-3.5 py-1 text-center text-base break-words whitespace-pre-line lg:text-xl'
            : 'min-w-0 px-6 text-center text-xl break-words whitespace-pre-line lg:text-3xl'}>{caption}</p>
        )}
        {!mediaUrl && (
          <Button variant="inverse" className="absolute right-3 bottom-3 border-white/40" onClick={onAddMedia}>Add video or audio</Button>
        )}
      </div>
      <div className="flex items-center gap-4">
        <Button className="min-w-20 border-stage-foreground bg-stage-foreground text-stage" disabled={!length} onClick={toggle}>{playing ? 'Pause' : 'Play'}</Button>
        <div className="relative flex h-14 flex-1 items-center gap-0.5 rounded-md has-focus-visible:outline-3 has-focus-visible:outline-[#8ea4ff]">
          {bars.map((bar, i) => (
            <span key={i} data-marked={bar.marked || undefined} className="flex-1 rounded-xs transition-colors duration-300"
              style={{ height: bar.height, background: bar.marked ? '#ffe03a' : bar.from <= time && length ? '#f1f4f6' : '#4a5560' }} />
          ))}
          <input type="range" min={0} max={length || 1} step={0.1} value={Math.min(time, length || 1)} disabled={!length}
            aria-label="Position" aria-valuetext={clock(time, false)}
            onChange={(e) => seek(Number(e.target.value))}
            className="absolute inset-0 w-full cursor-pointer opacity-0" />
        </div>
        <span className="font-mono text-sm text-[#b3bdc6] tabular-nums short:hidden">{clock(time, false)}<span className="max-sm:hidden"> / {clock(length, false)}</span></span>
      </div>
    </section>
  )
}
