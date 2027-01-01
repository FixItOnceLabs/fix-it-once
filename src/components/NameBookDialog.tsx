import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { AddNames, FIELD } from '@/components/AddNames'
import { BackupReminder } from '@/components/BackupReminder'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { SAMPLE } from '@/core/series'
import { clean, fold, LANGUAGES, makeName, type Language, type Name, type NameBook } from '@/core/names'

interface Props {
  /** Every name in use, and those that are only for the open series. */
  names: NameBook
  own?: NameBook
  series: string
  backedUp: boolean
  mayExpire: boolean
  message?: string
  onSave(entry: Name, was?: string, inSeries?: boolean): void
  onDelete(name: string): void
  onDeleteSeries(): void
  onAdd(pasted: string): void
  onImport(): void
  onExport(as: 'json' | 'csv'): void
}

const SEARCH_FROM = 8

export function NameBookDialog(props: Props) {
  const { names } = props
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline">
          <span>Name<span className="max-sm:sr-only short:sr-only"> book</span><span aria-hidden className="hidden max-sm:inline short:inline">s</span></span>
          <span id="names-count" className="rounded-md bg-highlight px-1.5 text-stage">{names.size}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl"><Book {...props} /></DialogContent>
    </Dialog>
  )
}

function Book({ names, own, series, mayExpire, onDeleteSeries, backedUp, message, onSave, onDelete, onAdd, onImport, onExport }: Props) {
  const [view, setView] = useState<'list' | 'add' | Name>('list')
  const [search, setSearch] = useState('')
  const list = useRef<HTMLUListElement>(null)
  const top = useRef<HTMLDivElement>(null)
  const returnTo = useRef('')

  // Focus would be lost with the button that changed the view.
  const first = useRef(true)
  useEffect(() => {
    if (first.current) { first.current = false; return }
    if (view !== 'list') return
    const edit = [...list.current?.querySelectorAll<HTMLElement>('[data-edit]') ?? []].find((b) => b.dataset.edit === returnTo.current)
    ;(edit ?? top.current?.querySelector('button'))?.focus()
  }, [view])

  if (typeof view === 'object')
    return <NameForm entry={view} names={names} series={series} inSeries={series === SAMPLE ? undefined : own?.has(view.name)}
      onCancel={() => setView('list')}
      onSave={(entry, inSeries) => { onSave(entry, view.name || undefined, inSeries); returnTo.current = entry.name; setView('list') }} />

  if (view === 'add')
    return (
      <>
        <DialogTitle>Add names</DialogTitle>
        <DialogDescription>They are suggested when a subtitle has something that sounds like them.</DialogDescription>
        <AddNames onAdd={(pasted) => { onAdd(pasted); setView('list') }} />
        <Button variant="outline" className="self-start" onClick={() => setView('list')}>Back</Button>
      </>
    )

  const wanted = fold(search)
  const shown = [...names.values()].filter((n) => !wanted || fold(n.name).includes(wanted) || n.wrong.some((w) => w.includes(wanted)))
  const remove = (name: string, i: number) => {
    onDelete(name)
    requestAnimationFrame(() => {
      const left = list.current?.querySelectorAll<HTMLElement>('[data-delete]')
      ;(left?.[Math.min(i, left.length - 1)] ?? top.current?.querySelector('button'))?.focus()
    })
  }
  return (
    <>
      <DialogTitle>Name book</DialogTitle>
      <DialogDescription>{series ? `Your main names, and those for “${series}”.` : 'Names and how captions get them wrong.'} Kept in this browser, on this device.</DialogDescription>
      <div ref={top} className="flex flex-wrap gap-2">
        <Button onClick={() => setView('add')}>Add names</Button>
        <Button variant="outline" onClick={onImport}>Import</Button>
        <Button variant="outline" disabled={!names.size} onClick={() => onExport('csv')}>Export CSV</Button>
        <Button variant="outline" disabled={!names.size} onClick={() => onExport('json')}>Export JSON</Button>
      </div>
      {!backedUp && names.size > 0 && <BackupReminder mayExpire={mayExpire} onBackUp={() => onExport('json')} />}
      <p role="status" className="empty:hidden">{message}</p>
      {names.size >= SEARCH_FROM && (
        <input type="search" aria-label="Find a name" placeholder="Find a name" className={FIELD} value={search} onChange={(e) => setSearch(e.target.value)} />
      )}
      {shown.length ? (
        <ul ref={list} className="-mx-2 min-h-0 overflow-y-auto px-2">
          {shown.map((n, i) => (
            <li key={n.name} className="cue flex items-center justify-between gap-3 border-t py-2">
              <span data-name={n.name} className="min-w-0 break-words">
                <strong className="font-semibold">{n.name}</strong>
                {own?.has(n.name) && <span className="ml-2 inline-block max-w-40 truncate rounded-md border px-1.5 align-bottom text-sm">{series}</span>}
                {n.keep && <span className="ml-2 rounded-md border px-1.5 text-sm">Keep as is</span>}
                {n.wrong.length > 0 && <span className="block text-sm text-muted-foreground">Fixes {n.wrong.join(', ')}</span>}
                {n.note && <span className="block text-sm text-muted-foreground">{n.note}</span>}
              </span>
              <span className="flex shrink-0 gap-1.5">
                <Button variant="outline" data-edit={n.name} aria-label={`Edit ${n.name}`} onClick={() => setView(n)}>Edit</Button>
                <Button variant="outline" data-delete className="max-sm:px-3" aria-label={`Delete ${n.name}`} onClick={() => remove(n.name, i)}>Delete</Button>
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="border-t pt-4">{names.size ? 'No name matches that.' : 'Nothing saved yet. Add names here, or correct one in a subtitle.'}</p>
      )}
      {series && series !== SAMPLE && (
        <Button variant="ghost" className="max-w-full justify-start self-start px-2 text-destructive" onClick={onDeleteSeries}><span className="truncate">Delete the series “{series}”</span></Button>
      )}
    </>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children(id: string, hintId?: string): ReactNode }) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-medium">{label}</label>
      {children(id, hint && `${id}-hint`)}
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

interface FormProps { entry: Name; names: NameBook; series: string; inSeries?: boolean; onSave(entry: Name, inSeries?: boolean): void; onCancel(): void }

function NameForm({ entry, names, series, inSeries, onSave, onCancel }: FormProps) {
  const [name, setName] = useState(entry.name)
  const [wrong, setWrong] = useState(entry.wrong.join('\n'))
  const [note, setNote] = useState(entry.note)
  const [keep, setKeep] = useState(entry.keep)
  const [other, setOther] = useState(entry.other)
  const [only, setOnly] = useState(inSeries)
  const typed = clean(name), taken = typed !== entry.name && names.has(typed)

  return (
    <>
      <DialogTitle>Edit {entry.name}</DialogTitle>
      <DialogDescription className="sr-only">Change the spelling, the wrong spellings it replaces, and its note.</DialogDescription>
      <form className="-mx-2 flex min-h-0 flex-col gap-4 overflow-y-auto px-2 pb-1 *:shrink-0" onSubmit={(e) => {
        e.preventDefault()
        if (!typed || taken) return
        onSave(makeName(typed, {
          wrong: wrong.split(/\n/).map(fold).filter((w) => w && w !== typed), note: clean(note), keep,
          other: Object.fromEntries(Object.entries(other).map(([code, value]) => [code, clean(value)]).filter(([, value]) => value)),
        }), only)
      }}>
        <Field label="Correct spelling">
          {(id) => <input id={id} autoFocus required aria-invalid={taken} className={FIELD} value={name} onChange={(e) => setName(e.target.value)} />}
        </Field>
        {taken && <p role="alert" className="text-destructive">“{typed}” is already in your name book.</p>}
        <Field label="Wrong spellings" hint="One per line. These are added for you when you fix a subtitle.">
          {(id, hint) => <textarea id={id} aria-describedby={hint} rows={3} spellCheck={false} className={FIELD} value={wrong} onChange={(e) => setWrong(e.target.value)} />}
        </Field>
        <Field label="Note">
          {(id) => <input id={id} className={FIELD} value={note} onChange={(e) => setNote(e.target.value)} />}
        </Field>
        {only !== undefined && (
          <label className="flex min-h-11 items-start gap-3">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-ring" checked={only} onChange={(e) => setOnly(e.target.checked)} />
            <span className="min-w-0 break-words">Only for “{series}”<span className="block text-sm text-muted-foreground">Untick to use this name everywhere.</span></span>
          </label>
        )}
        <label className="flex min-h-11 items-start gap-3">
          <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-ring" checked={keep} onChange={(e) => setKeep(e.target.checked)} />
          <span>Keep as is<span className="block text-sm text-muted-foreground">Never change this word. For words from another language, such as “yaar” in Hinglish.</span></span>
        </label>
        <details>
          <summary className="cursor-pointer py-2.5 font-medium">Spelling in other languages</summary>
          <p className="mb-3 text-sm text-muted-foreground">You can leave these empty. They are for translation, which is planned.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {(Object.entries(LANGUAGES) as [Language, string][]).map(([code, language]) => (
              <Field key={code} label={language}>
                {(id) => <input id={id} lang={code === 'zh' ? 'zh-Hans' : code} className={FIELD} value={other[code] ?? ''} onChange={(e) => setOther({ ...other, [code]: e.target.value })} />}
              </Field>
            ))}
          </div>
        </details>
        <div className="flex gap-2">
          <Button type="submit" disabled={!typed || taken}>Save</Button>
          <Button variant="outline" onClick={onCancel}>Cancel</Button>
        </div>
      </form>
    </>
  )
}
