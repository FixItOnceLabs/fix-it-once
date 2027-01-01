import { useEffect, useRef, useState } from 'react'
import { FIELD } from '@/components/AddNames'
import { Button } from '@/components/ui/button'
import { clock, cn, seconds } from '@/lib/utils'

export interface Shift { ms: number; /** The first line to move. Undefined moves every line. */ fromId?: number }

interface Props {
  shift: Shift
  /** The selected line, and when it starts in the file. */
  selected: { id: number; start: number }
  fromStart?: number
  earliest: number
  onChange(shift: Shift): void
  onApply(): void
  onClose(): void
}

const written = (ms: number) => String(ms / 1000)
/** Reads seconds typed with a point or a comma. */
const read = (text: string) => {
  const plain = text.trim().replace(',', '.').replace(/^[−–]/, '-')
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(plain) ? Math.round(Number(plain) * 1000) : undefined
}

/** Moves the timings. The lines and the video show the result while this is open, and nothing is changed until Apply. */
export function TimingPanel({ shift, selected, fromStart, earliest, onChange, onApply, onClose }: Props) {
  const [text, setText] = useState(written(shift.ms))
  const box = useRef<HTMLInputElement>(null)
  useEffect(() => { box.current?.focus(); box.current?.select() }, [])
  const typed = read(text), tooEarly = typed !== undefined && typed < earliest
  const set = (next: string) => {
    setText(next)
    // The preview stops at the earliest time possible.
    onChange({ ...shift, ms: Math.max(earliest, read(next) ?? 0) })
  }
  const nudge = (by: number) => set(written(Math.max(earliest, (typed ?? 0) + by)))

  return (
    <section aria-label="Shift timings" className="mx-3 mb-2 flex flex-col gap-3 rounded-2xl border bg-card p-4 max-sm:gap-2 max-sm:p-3 lg:mx-8"
      onKeyDown={(e) => { if (e.key === 'Escape') onClose() }}>
      <fieldset className="flex flex-wrap gap-x-5">
        <legend className="sr-only">Which lines</legend>
        {([['All lines', undefined], [`From ${clock(fromStart ?? selected.start)} on`, shift.fromId ?? selected.id]] as const).map(([label, fromId]) => (
          <label key={label} className="flex min-h-11 cursor-pointer items-center gap-2">
            <input type="radio" name="shift" className="size-5 accent-ring" checked={shift.fromId === fromId} onChange={() => onChange({ ...shift, fromId })} />{label}
          </label>
        ))}
      </fieldset>
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); if (typed && !tooEarly) onApply() }}>
        <div className="flex items-center gap-1.5 max-sm:w-full">
          <Button variant="outline" className="px-2.5" aria-label="1 second earlier" onClick={() => nudge(-1000)}>−1</Button>
          <Button variant="outline" className="px-2.5" aria-label="0.1 seconds earlier" onClick={() => nudge(-100)}>−0.1</Button>
          <input ref={box} type="text" aria-label="Seconds to shift by" aria-describedby="shift-says" aria-invalid={typed === undefined || tooEarly}
            className={cn(FIELD, 'h-10 min-w-16 text-center font-mono max-lg:h-11 max-sm:flex-1 sm:w-24')} value={text} onChange={(e) => set(e.target.value)} />
          <Button variant="outline" className="px-2.5" aria-label="0.1 seconds later" onClick={() => nudge(100)}>+0.1</Button>
          <Button variant="outline" className="px-2.5" aria-label="1 second later" onClick={() => nudge(1000)}>+1</Button>
        </div>
        <Button type="submit" disabled={!typed || tooEarly}>Apply</Button>
        <Button variant="outline" onClick={onClose}>Cancel</Button>
      </form>
      <p id="shift-says" role="status" className={cn('text-sm', typed === undefined || tooEarly ? 'text-destructive' : 'text-muted-foreground')}>
        {typed === undefined ? 'Type seconds, such as 1.5 or -0.25.'
          : tooEarly ? `These lines can move at most ${seconds(earliest)} earlier.`
            : typed ? `Showing them ${seconds(typed)} ${typed > 0 ? 'later' : 'earlier'}. Press Play to check.`
              : 'Use a minus sign to show them earlier.'}
      </p>
    </section>
  )
}
