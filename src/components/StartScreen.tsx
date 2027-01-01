import type { ReactNode } from 'react'
import { AddNames } from '@/components/AddNames'
import { BackupReminder } from '@/components/BackupReminder'
import { Button } from '@/components/ui/button'
import { TOPICS, type TopicId } from '@/core/samples'
import { count } from '@/lib/utils'

interface Props {
  /** Undefined until the user has answered. */
  topic?: TopicId
  asking: boolean
  /** True if subtitles can be made from a video here. */
  canListen: boolean
  names: number
  remind: boolean
  mayExpire: boolean
  message?: string
  error?: string
  /** The series picker and the install hint. */
  series: ReactNode
  install: ReactNode
  onTopic(topic: TopicId): void
  onAsk(): void
  onAdd(pasted: string): void
  onBackUp(): void
  onOpen(): void
  onSample(): void
}

export const StartScreen = (props: Props) => (
  <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4 lg:p-8">
    <div className="m-auto w-full max-w-5xl">
      {props.asking ? <Question {...props} /> : <Start {...props} />}
      {props.install}
    </div>
  </main>
)

const Question = ({ topic, error, onTopic }: Props) => (
  <section className="rounded-2xl bg-card p-6 lg:p-10">
    <p role="alert" className="font-medium break-words text-destructive not-empty:mb-4">{error}</p>
    <h2 className="text-[34px] max-sm:text-[28px]">What are you subtitling?</h2>
    <p className="mt-3 mb-6 text-muted-foreground">You get a sample and example names to match. You can change this later.</p>
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {(Object.keys(TOPICS) as TopicId[]).map((id) => (
        <Button key={id} variant="outline" autoFocus={id === topic} aria-pressed={topic && id === topic} className="h-14 justify-start px-4 max-lg:h-14" onClick={() => onTopic(id)}>{TOPICS[id].label}</Button>
      ))}
    </div>
    <Button variant="ghost" className="mt-4 px-2" onClick={() => onTopic('videos')}>Skip</Button>
  </section>
)

const Start = ({ canListen, topic, names, remind, mayExpire, message, error, series, onAsk, onAdd, onBackUp, onOpen, onSample }: Props) => (
  <>
    {remind && <BackupReminder className="mb-4" mayExpire={mayExpire} onBackUp={onBackUp} />}
    <div className="grid gap-4 md:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <section className="rounded-2xl bg-card p-6 lg:p-8">
        <h2 className="mb-3 text-[28px]">{names ? 'Add more names' : 'Add your names first'}</h2>
        <AddNames examples={TOPICS[topic ?? 'videos'].examples} onAdd={onAdd} />
        <p role="status" className="mt-3 text-sm">{message}</p>
        <p className="mt-1 mb-4 text-sm text-muted-foreground">{names ? `${count(names, 'name')} in your name book.` : 'You can skip this and fix names as you go.'}</p>
        {series}
      </section>
      <section className="flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-muted-foreground bg-card px-6 py-10 text-center">
        <p role="alert" className="mx-auto max-w-md font-medium break-words text-destructive not-empty:mb-6">{error}</p>
        <h2 className="text-[34px] max-sm:text-[28px]">{canListen ? 'Drop a video or subtitle file here' : 'Drop a subtitle file here'}</h2>
        <p className="mx-auto mt-3 mb-7 max-w-md text-muted-foreground">
          Fix a name once and Fix It Once remembers it for your next video. Your files stay on this device.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <Button onClick={onOpen}>{error ? 'Choose another file' : 'Choose a file'}</Button>
          <Button variant="outline" onClick={onSample}>Try a sample</Button>
        </div>
        <p className="mt-6 text-sm text-muted-foreground">{canListen ? 'Make subtitles from a video or audio file, or open SRT or VTT subtitles.' : 'SRT or VTT subtitles. You can add the video or audio too.'}</p>
        <Button variant="ghost" className="mt-2 px-2 text-sm whitespace-normal underline underline-offset-4" onClick={onAsk}>
          {topic ? `Sample: ${TOPICS[topic].label}. Change` : 'Choose what you are subtitling'}
        </Button>
      </section>
    </div>
  </>
)
