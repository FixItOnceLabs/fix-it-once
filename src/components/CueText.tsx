import { Fragment, type CSSProperties, type ReactNode } from 'react'
import { finder, fit } from '@/core/matching'
import type { Suggestion } from '@/core/memory'
import type { Recent } from '@/hooks/useEditor'
import { cn } from '@/lib/utils'

/** Only the first few lines animate. Hundreds at once would make a long file slow. */
export const ANIMATED_LINES = 12

interface Props { text: string; suggestions: readonly Suggestion[]; recent?: Recent; order: number }

/**
 * A subtitle with its suggestions and latest fix marked.
 * data-at holds each piece's place in the real text, so a click can put the cursor there.
 */
export function CueText({ text, suggestions, recent, order }: Props) {
  const marks: { at: number; length: number; node: (found: string) => ReactNode }[] = []
  const style = { '--wait': `${Math.min(order, 6) * 0.08}s` } as CSSProperties

  for (const { to, hits, kind } of suggestions)
    for (const { at, found } of hits)
      marks.push({
        at, length: found.length, node: (old) => (
          <>
            <span data-at={at} className="text-muted-foreground line-through decoration-2">{old}</span>{' '}
            <span data-at={at} data-fixed aria-hidden className={cn('mark', kind !== 'saved' ? 'mark-guess' : order < ANIMATED_LINES && 'mark-sweep')} style={style}>{fit(old, to)}</span>
          </>
        ),
      })
  for (const { from, to } of recent?.pairs ?? [])
    for (const m of text.matchAll(finder(to)))
      marks.push({
        at: m.index, length: m[0].length, node: (now) => recent!.kind === 'learned'
          ? <span data-at={m.index} data-learned className="mark mark-sweep">{now}</span>
          : <>{recent!.ids.size <= ANIMATED_LINES && <span aria-hidden className="fold text-muted-foreground line-through">{from}</span>}<span data-at={m.index} className="fixed-word">{now}</span></>,
      })

  marks.sort((a, b) => a.at - b.at)
  const parts: ReactNode[] = []
  let done = 0
  for (const { at, length, node } of marks) {
    if (at < done) continue
    parts.push(<span data-at={done}>{text.slice(done, at)}</span>, node(text.slice(at, at + length)))
    done = at + length
  }
  parts.push(<span data-at={done}>{text.slice(done)}</span>)
  return parts.map((part, i) => <Fragment key={i}>{part}</Fragment>)
}

/** The place in the subtitle's text under the pointer. */
export function placeAt(x: number, y: number): number | undefined {
  let node: Node | null | undefined, offset = 0
  if (document.caretPositionFromPoint) {
    const at = document.caretPositionFromPoint(x, y)
    node = at?.offsetNode
    offset = at?.offset ?? 0
  } else {
    // Safari before 18.4
    const range = (document as { caretRangeFromPoint?(x: number, y: number): Range | null }).caretRangeFromPoint?.(x, y)
    node = range?.startContainer
    offset = range?.startOffset ?? 0
  }
  const piece = node?.parentElement?.closest<HTMLElement>('[data-at]')
  return piece ? Number(piece.dataset.at) + ('fixed' in piece.dataset ? 0 : offset) : undefined
}
