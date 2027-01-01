import { useId, useState } from 'react'
import { Button } from '@/components/ui/button'

export const FIELD = 'w-full rounded-[10px] border border-muted-foreground bg-background px-3 py-2 text-base'

/** A box to type or paste many names into. */
export function AddNames({ examples = ['Woolloomooloo', 'Priyanka', 'Glowberry'], onAdd }: { examples?: readonly string[]; onAdd(pasted: string): void }) {
  const [text, setText] = useState(''), id = useId()
  return (
    <form className="flex flex-col items-start gap-3" onSubmit={(e) => { e.preventDefault(); onAdd(text); setText('') }}>
      <label htmlFor={id} className="text-sm text-muted-foreground">People, places, brands or products. One per line, or paste a list.</label>
      <textarea id={id} rows={4} spellCheck={false} className={FIELD} value={text} placeholder={examples.join('\n')}
        onChange={(e) => setText(e.target.value)} />
      <Button type="submit" variant="outline" disabled={!text.trim()}>Add names</Button>
    </form>
  )
}
