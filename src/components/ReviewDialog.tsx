import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import type { Match } from '@/core/editor'
import { clock, count } from '@/lib/utils'
import { ANIMATED_LINES, CueText } from './CueText'

interface Props { matches?: Match[]; onApprove(approved: Match[]): void; onClose(): void }

/** Lists every match, so nothing is changed without being seen first. */
export const ReviewDialog = ({ matches, onApprove, onClose }: Props) => (
  <Dialog open={matches !== undefined} onOpenChange={(open) => { if (!open) onClose() }}>
    {matches && <Review matches={matches} onApprove={onApprove} />}
  </Dialog>
)

function Review({ matches, onApprove }: { matches: Match[]; onApprove(approved: Match[]): void }) {
  const isSaved = ({ suggestion }: Match) => suggestion.kind === 'saved'
  const [ticked, setTicked] = useState(() => new Set(matches.filter(isSaved)))
  const tick = (some: Match[], on: boolean) => setTicked((old) => {
    const next = new Set(old)
    for (const match of some) if (on) next.add(match); else next.delete(match)
    return next
  })

  const group = (title: string, hint: string, some: Match[]) => {
    if (!some.length) return null
    const all = some.every((match) => ticked.has(match))
    return (
      <section aria-label={title}>
        <div className="flex items-center justify-between gap-3 border-t pt-3 pb-1">
          <h3 className="font-semibold">{title} <span className="font-normal text-muted-foreground">({some.length.toLocaleString('en')})</span></h3>
          <Button variant="outline" aria-label={`${all ? 'Untick' : 'Tick'} all: ${title}`} onClick={() => tick(some, !all)}>{all ? 'Untick all' : 'Tick all'}</Button>
        </div>
        <p className="pb-2 text-sm text-muted-foreground">{hint}</p>
        <ul>
          {some.map((match) => {
            const { cue, suggestion } = match
            return (
              <li key={`${cue.id} ${suggestion.from}`} className="cue">
                <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-lg px-2 py-2 hover:bg-background">
                  <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-ring" checked={ticked.has(match)} onChange={(e) => tick([match], e.target.checked)}
                    aria-label={`At ${clock(cue.start)}, change ${suggestion.hits[0]!.found} to ${suggestion.to}: ${cue.text}`} />
                  <span className="shrink-0 pt-px font-mono text-sm text-muted-foreground max-sm:hidden">{clock(cue.start)}</span>
                  <span className="min-w-0 break-words whitespace-pre-wrap"><CueText text={cue.text} suggestions={[suggestion]} order={ANIMATED_LINES} /></span>
                </label>
              </li>
            )
          })}
        </ul>
      </section>
    )
  }

  return (
    <DialogContent className="max-w-2xl">
      <DialogTitle>Review the matches</DialogTitle>
      <DialogDescription>Only the ticked ones change. You can undo them all in one step.</DialogDescription>
      <div className="-mx-2 flex min-h-0 flex-col gap-4 overflow-y-auto px-2 pb-1">
        {group('Saved spellings', 'You have fixed these before.', matches.filter(isSaved))}
        {group('Please check', 'These sound like a name in your name book, or have different capitals. Tick the ones that are right.', matches.filter((m) => !isSaved(m)))}
      </div>
      <Button disabled={!ticked.size} onClick={() => onApprove(matches.filter((match) => ticked.has(match)))}>
        {ticked.size ? `Fix ${count(ticked.size, 'match', 'matches')}` : 'Nothing ticked'}
      </Button>
    </DialogContent>
  )
}
