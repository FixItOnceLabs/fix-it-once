import { DropdownMenu } from 'radix-ui'
import { Button } from '@/components/ui/button'
import type { Format } from '@/core/subtitles'

interface Props { format: Format; onExport(as: Format): void }

/** The format of the opened file comes first, because only that one is written back exactly. */
export const ExportMenu = ({ format, onExport }: Props) => (
  <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger asChild>
      <Button>Export</Button>
    </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" sideOffset={6} className="appear z-30 min-w-52 rounded-xl border bg-card p-1.5 text-foreground shadow-xl">
        {(format === 'srt' ? ['srt', 'vtt'] as const : ['vtt', 'srt'] as const).map((as) => (
          <DropdownMenu.Item key={as} onSelect={() => onExport(as)}
            className="flex min-h-11 cursor-pointer items-center justify-between gap-4 rounded-lg px-3 outline-none data-highlighted:bg-background data-highlighted:outline-2 data-highlighted:outline-ring">
            <span>{as.toUpperCase()} file</span>
            <span className="text-sm text-muted-foreground">{as === format ? 'Same as opened' : 'Converted'}</span>
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
  </DropdownMenu.Root>
)
