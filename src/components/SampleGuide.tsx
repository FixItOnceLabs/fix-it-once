import { Button } from '@/components/ui/button'
import { TOPICS, type TopicId } from '@/core/samples'

interface Props { topic: TopicId; part: 0 | 1; fixed: boolean; onNext(): void; onOpen(): void }

/** Leads through the sample: fix a name in the first file, then see it suggested in the second. */
export function SampleGuide({ topic, part, fixed, onNext, onOpen }: Props) {
  const { right, wrong } = TOPICS[topic]
  return (
    <section aria-label="Sample" className="mx-3 mb-2 flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3 lg:mx-8">
      <p role="status" className="min-w-52 flex-1">
        <strong className="font-semibold">File {part + 1} of 2. </strong>
        {part ? <>“{right}” is suggested this time. Press Use it, or Fix all.</>
          : fixed ? <>Saved. Now see what happens in the next file.</>
            : <>Select a line with “{wrong}” and change it to <strong className="font-semibold">{right}</strong>.</>}
      </p>
      {part ? <Button onClick={onOpen}>Open my own file</Button> : fixed && <Button onClick={onNext}>Open the next file</Button>}
    </section>
  )
}
