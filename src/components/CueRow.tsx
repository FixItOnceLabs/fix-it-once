import { memo, useLayoutEffect, useRef, type CSSProperties, type KeyboardEvent, type MouseEvent } from 'react'
import { Button } from '@/components/ui/button'
import type { Suggestion } from '@/core/memory'
import type { Cue } from '@/core/srt'
import type { Recent } from '@/hooks/useEditor'
import { clock, cn } from '@/lib/utils'
import { ANIMATED_LINES, CueText, placeAt } from './CueText'

interface Props {
  cue: Cue
  suggestions: readonly Suggestion[]
  recent?: Recent
  /** Position among the lines with suggestions, so they light up in turn. */
  order: number
  active: boolean
  /** Where to put the cursor while this line is being edited. */
  editingAt?: number
  onSelect(id: number): void
  onEdit(id: number, at: number): void
  onSave(id: number, text: string, keepFocus: boolean): void
  onCancel(id: number): void
  onMove(id: number, by: 1 | -1): void
  onUse(id: number, suggestion: Suggestion): void
  onSkip(id: number, from: string): void
}

const TEXT = 'w-full rounded-[10px] border-2 px-3 py-1.5 text-[19px] leading-normal lg:text-[21px]'

export const CueRow = memo(function CueRow(props: Props) {
  const { cue, suggestions, recent, order, active, editingAt } = props
  const when = clock(cue.start)

  const click = (e: MouseEvent) =>
    // A click made with the keyboard has no position.
    props.onEdit(cue.id, (e.detail > 0 ? placeAt(e.clientX, e.clientY) : undefined) ?? cue.text.length)
  const arrows = (e: KeyboardEvent) => {
    if (e.altKey || (e.key !== 'ArrowDown' && e.key !== 'ArrowUp')) return
    e.preventDefault()
    props.onMove(cue.id, e.key === 'ArrowDown' ? 1 : -1)
  }

  return (
    <li
      id={`cue-${cue.id}`}
      aria-current={active || undefined}
      className="cue grid grid-cols-[auto_4px_minmax(0,1fr)] items-center gap-x-2 py-1 pr-1 sm:grid-cols-[4.75rem_4px_minmax(0,1fr)_auto]"
    >
      <span className="self-start pt-3 text-right font-mono text-sm text-muted-foreground max-sm:text-xs">{when}</span>
      <span className={cn('self-stretch rounded-xs transition-colors duration-300',
        suggestions.length ? 'bg-highlight' : active ? 'bg-ring' : 'bg-border')} />
      {editingAt === undefined ? (
        <button
          type="button"
          data-text={cue.text}
          tabIndex={active ? 0 : -1}
          onClick={click}
          onFocus={() => props.onSelect(cue.id)}
          onKeyDown={arrows}
          className={cn(TEXT, 'min-h-12 cursor-text border-transparent text-left break-words whitespace-pre-wrap hover:bg-card')}
        >
          <span className="sr-only">Edit line at {when}: </span>
          <CueText text={cue.text} suggestions={suggestions} recent={recent} order={order} />
        </button>
      ) : (
        <CueInput {...props} when={when} at={editingAt} />
      )}
      {suggestions.length > 0 && (
        <div className={cn('flex flex-wrap gap-1.5 max-sm:col-start-3 max-sm:px-3 max-sm:pb-2', suggestions.length > 1 && 'col-start-3 col-end-[-1] px-3 pb-2', order < ANIMATED_LINES && 'appear')}
          style={{ '--wait': `${Math.min(order, 6) * 0.08}s` } as CSSProperties}>
          {suggestions.map((s) => {
            const found = s.hits[0]!.found
            return (
              <div key={s.from} className="flex gap-1.5">
                <Button data-use aria-label={`${suggestions.length > 1 ? `Use ${s.to}` : 'Use it'}: change ${found} to ${s.to}`}
                  className="max-w-56" onClick={() => props.onUse(cue.id, s)}>
                  {suggestions.length > 1 ? <span className="truncate">Use {s.to}</span> : 'Use it'}
                </Button>
                <Button variant="outline" aria-label={`Skip: keep ${found}`} onClick={() => props.onSkip(cue.id, s.from)}>Skip</Button>
              </div>
            )
          })}
        </div>
      )}
    </li>
  )
})

function CueInput({ cue, when, at, onSave, onCancel }: Props & { when: string; at: number }) {
  const box = useRef<HTMLTextAreaElement>(null)
  const finished = useRef(false)

  useLayoutEffect(() => {
    box.current!.focus()
    box.current!.setSelectionRange(at, at)
  }, [at])

  const finish = (action: () => void) => {
    if (finished.current) return
    finished.current = true
    action()
  }
  return (
    <textarea
      ref={box}
      rows={cue.text.split('\n').length}
      defaultValue={cue.text}
      aria-label={`Subtitle at ${when}`}
      aria-description="Enter saves, Shift and Enter adds a line, Escape cancels."
      spellCheck
      className={cn(TEXT, 'block min-h-12 resize-none border-ring bg-card outline-none [field-sizing:content]')}
      onBlur={(e) => {
        // Switching to another window also blurs the box. That is not the end of the edit.
        if (document.activeElement === e.target) return
        finish(() => onSave(cue.id, e.target.value, false))
      }}
      onKeyDown={(e) => {
        if (e.nativeEvent.isComposing) return // choosing a character with an input method
        if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
          e.preventDefault()
          finish(() => onSave(cue.id, e.currentTarget.value, true))
        } else if (e.key === 'Escape') {
          e.preventDefault()
          finish(() => onCancel(cue.id))
        }
      }}
    />
  )
}
