import { Button } from '@/components/ui/button'

interface Props { error?: string; onOpen(): void; onSample(): void }

export const StartScreen = ({ error, onOpen, onSample }: Props) => (
  <main className="flex flex-1 items-center justify-center p-5">
    <div className="w-full max-w-xl rounded-2xl border-2 border-dashed border-muted-foreground bg-card px-6 py-14 text-center">
      <p role="alert" className="mx-auto max-w-md font-medium break-words text-destructive not-empty:mb-6">{error}</p>
      <h2 className="text-[34px]">Drop a subtitle file here</h2>
      <p className="mx-auto mt-3 mb-7 max-w-md text-muted-foreground">
        Fix a name once and Fix It Once remembers it for your next video. Your files stay on this device.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onOpen}>{error ? 'Choose another file' : 'Choose a file'}</Button>
        <Button variant="outline" onClick={onSample}>Try a sample</Button>
      </div>
      <p className="mt-6 text-sm text-muted-foreground">SRT subtitles. You can add the video or audio too.</p>
    </div>
  </main>
)
