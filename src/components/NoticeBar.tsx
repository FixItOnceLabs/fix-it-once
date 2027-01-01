import { Button } from '@/components/ui/button'
import type { Notice } from '@/hooks/useEditor'
import { count } from '@/lib/utils'

interface Props {
  notice?: Notice
  matches: number
  /** Set when the matches are only for these names. */
  names?: string[]
  onFix(): void
  onBackUp(): void
  onUndo(): void
  onDismiss(): void
}

export function NoticeBar({ notice, matches, names, onFix, onBackUp, onUndo, onDismiss }: Props) {
  const text = notice && [
    notice.text,
    matches > 0 && (names
      ? `${count(matches, 'more match', 'more matches')} for ${names.length === 1 ? `“${names[0]}”` : 'these names'}.`
      : `${count(matches, 'match', 'matches')} for your name book.`),
  ].filter(Boolean).join(' ')

  // The two regions always exist, because screen readers only announce changes inside them.
  return (
    <div className="pointer-events-none z-10 max-lg:mx-3 max-lg:has-data-notice:my-2 lg:absolute lg:inset-x-8 lg:bottom-7">
      <p role="alert" className="sr-only">{notice?.kind === 'error' && text}</p>
      <p role="status" className="sr-only">{notice?.kind === 'info' && text}</p>
      {notice && (
        <div data-notice className="appear pointer-events-auto flex flex-wrap items-center gap-2 rounded-[14px] bg-primary p-3 pl-5 max-sm:gap-1 max-sm:p-2 max-sm:pl-4 text-primary-foreground shadow-xl">
          <span aria-hidden className="min-w-48 flex-1 break-words">{text}</span>
          {matches > 0 && (
            <Button id="fix-all" variant="highlight" onClick={onFix}>{matches === 1 ? 'Fix 1 match' : `Fix all ${matches.toLocaleString('en')} matches`}</Button>
          )}
          {notice.backUp && <Button variant="highlight" onClick={onBackUp}>Back up name book</Button>}
          {notice.canUndo && <Button id="undo" variant="inverse" onClick={onUndo}>Undo</Button>}
          <Button variant="ghost" className="px-2" onClick={onDismiss}>Close</Button>
        </div>
      )}
    </div>
  )
}
