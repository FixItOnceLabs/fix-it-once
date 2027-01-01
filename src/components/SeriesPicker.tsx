import { useState } from 'react'
import { FIELD } from '@/components/AddNames'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { clean } from '@/core/names'
import { SAMPLE } from '@/core/series'
import { cn } from '@/lib/utils'

interface Props { series: readonly string[]; current: string; className?: string; onChoose(name: string): void }

const NEW = '\n'

/** Chooses which series' names are used on top of the main name book. */
export function SeriesPicker({ series, current, className, onChoose }: Props) {
  const [adding, setAdding] = useState(false), [typed, setTyped] = useState('')
  const name = clean(typed), taken = name === SAMPLE || series.includes(name)
  const close = () => { setAdding(false); setTyped('') }
  return (
    <>
      <label className={cn('flex min-w-0 items-center gap-2', className)}>
        <span className="text-sm text-muted-foreground">Series</span>
        <select value={current} onChange={(e) => (e.target.value === NEW ? setAdding(true) : onChoose(e.target.value))}
          className="h-10 min-w-0 flex-1 truncate rounded-[10px] border bg-card px-2 text-base max-lg:h-11">
          <option value="">None</option>
          {series.map((s) => <option key={s} value={s}>{s}</option>)}
          <option value={NEW}>New series…</option>
        </select>
      </label>
      <Dialog open={adding} onOpenChange={(open) => { if (!open) close() }}>
        <DialogContent>
          <DialogTitle>New series</DialogTitle>
          <DialogDescription>For a course or a show with its own names. They are used on top of your main name book, and only while the series is chosen.</DialogDescription>
          <form className="flex flex-col items-start gap-3" onSubmit={(e) => { e.preventDefault(); if (name && !taken) { onChoose(name); close() } }}>
            <label className="w-full font-medium">Name of the series
              <input autoFocus className={cn(FIELD, 'mt-1.5 font-normal')} value={typed} onChange={(e) => setTyped(e.target.value)} />
            </label>
            {name && taken && <p role="alert" className="text-destructive">“{name}” is already used.</p>}
            <Button type="submit" disabled={!name || taken}>Create</Button>
          </form>
        </DialogContent>
      </Dialog>
    </>
  )
}
