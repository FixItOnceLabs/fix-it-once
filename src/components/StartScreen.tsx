import { AddNames } from '@/components/AddNames'
import { BackupReminder } from '@/components/BackupReminder'
import { Button } from '@/components/ui/button'
import { count } from '@/lib/utils'

interface Props {
  names: number
  remind: boolean
  message?: string
  error?: string
  onAdd(pasted: string): void
  onBackUp(): void
  onOpen(): void
  onSample(): void
}

export const StartScreen = ({ names, remind, message, error, onAdd, onBackUp, onOpen, onSample }: Props) => (
  <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 lg:p-8">
    <div className="m-auto w-full max-w-5xl">
      {remind && <BackupReminder className="mb-4" onBackUp={onBackUp} />}
      <div className="grid gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <section className="rounded-2xl bg-card p-6 lg:p-8">
          <h2 className="mb-3 text-[28px]">{names ? 'Add more names' : 'Add your names first'}</h2>
          <AddNames onAdd={onAdd} />
          <p role="status" className="mt-3 text-sm">{message}</p>
          <p className="mt-1 text-sm text-muted-foreground">{names ? `${count(names, 'name')} in your name book.` : 'You can skip this and fix names as you go.'}</p>
        </section>
        <section className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-muted-foreground bg-card px-6 py-10 text-center">
          <p role="alert" className="mx-auto max-w-md font-medium break-words text-destructive not-empty:mb-6">{error}</p>
          <h2 className="text-[34px]">Drop a subtitle file here</h2>
          <p className="mx-auto mt-3 mb-7 max-w-md text-muted-foreground">
            Fix a name once and Fix It Once remembers it for your next video. Your files stay on this device.
          </p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button onClick={onOpen}>{error ? 'Choose another file' : 'Choose a file'}</Button>
            <Button variant="outline" onClick={onSample}>Try a sample</Button>
          </div>
          <p className="mt-6 text-sm text-muted-foreground">SRT or VTT subtitles. You can add the video or audio too.</p>
        </section>
      </div>
    </div>
  </main>
)
