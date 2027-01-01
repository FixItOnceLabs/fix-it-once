import { Button } from '@/components/ui/button'
import type { Notice } from '@/hooks/useEditor'
import { count } from '@/lib/utils'

interface Props { notice?: Notice; lines: number; onFix(): void; onUndo(): void; onDismiss(): void }

export function NoticeBar({ notice, lines, onFix, onUndo, onDismiss }: Props) {
  const offer = notice?.offer && lines > 0
  const text = notice && [
    notice.text,
    offer && (notice.offer === 'all'
      ? `${count(lines, 'line has', 'lines have')} words you have fixed before.`
      : `${count(lines, 'more line has', 'more lines have')} the old spelling.`),
  ].filter(Boolean).join(' ')

  // The two regions always exist, because screen readers only announce changes inside them.
  return (
    <div className="pointer-events-none absolute inset-x-3 bottom-3 z-10 lg:inset-x-8 lg:bottom-7">
      <p role="alert" className="sr-only">{notice?.kind === 'error' && text}</p>
      <p role="status" className="sr-only">{notice?.kind === 'info' && text}</p>
      {notice && (
        <div data-notice className="appear pointer-events-auto flex flex-wrap items-center gap-2 rounded-[14px] bg-primary p-3 pl-5 text-primary-foreground shadow-xl">
          <span aria-hidden className="min-w-48 flex-1 break-words">{text}</span>
          {offer && <Button variant="highlight" onClick={onFix}>{lines === 1 ? 'Fix 1 line' : lines === 2 ? 'Fix both lines' : `Fix all ${lines.toLocaleString('en')} lines`}</Button>}
          {notice.canUndo && <Button id="undo" variant="inverse" onClick={onUndo}>Undo</Button>}
          <Button variant="ghost" className="px-2" onClick={onDismiss}>Close</Button>
        </div>
      )}
    </div>
  )
}
