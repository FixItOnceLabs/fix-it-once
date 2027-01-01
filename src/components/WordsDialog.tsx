import { useRef } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import type { Words } from '@/core/memory'

interface Props { words: Words; message?: string; onForget(from: string): void; onImport(): void; onExport(): void }

export function WordsDialog({ words, message, onForget, onImport, onExport }: Props) {
  const list = useRef<HTMLUListElement>(null)
  const forget = (from: string, i: number) => {
    onForget(from)
    requestAnimationFrame(() => {
      const left = list.current?.querySelectorAll('button')
      ;(left?.[Math.min(i, left.length - 1)] ?? document.getElementById('import-words'))?.focus()
    })
  }
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <span className="max-sm:sr-only">Your words</span><span aria-hidden className="sm:hidden">Words</span>
          <span id="words-count" className="rounded-md bg-highlight px-1.5 text-stage">{words.size}</span>
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogTitle>Your words</DialogTitle>
        <DialogDescription>Fixes you have made, kept in this browser on this device.</DialogDescription>
        <div className="flex flex-wrap gap-2">
          <Button id="import-words" variant="outline" onClick={onImport}>Import list</Button>
          <Button variant="outline" disabled={!words.size} onClick={onExport}>Export list</Button>
        </div>
        <p role="status" className="empty:hidden">{message}</p>
        {words.size ? (
          <ul ref={list} className="-mx-2 min-h-0 overflow-y-auto px-2">
            {[...words].map(([from, to], i) => (
              <li key={from} className="flex items-center justify-between gap-3 border-t py-2">
                <span className="min-w-0 break-words"><span className="text-muted-foreground">{from}</span> becomes <strong className="font-semibold">{to}</strong></span>
                <Button variant="outline" aria-label={`Forget ${from}`} onClick={() => forget(from, i)}>Forget</Button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="border-t pt-4">Nothing saved yet. Correct a word in a subtitle and it appears here.</p>
        )}
      </DialogContent>
    </Dialog>
  )
}
