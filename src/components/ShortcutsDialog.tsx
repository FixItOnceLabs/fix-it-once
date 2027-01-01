import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'

const KEYS = [
  ['Move between lines', '↑ ↓'],
  ['Edit the line', 'Enter'],
  ['Save the edit', 'Enter'],
  ['New line inside a subtitle', 'Shift Enter'],
  ['Cancel the edit', 'Esc'],
  ['Next or previous suggestion', 'Alt ↓ or Alt ↑'],
  ['Use the suggestion', 'Alt Enter'],
  ['Skip the suggestion', 'Alt Backspace'],
  ['Play or pause', 'Alt P'],
  ['Undo', 'Ctrl Z'],
  ['Open a file', 'Ctrl O'],
  ['Export subtitles', 'Ctrl S'],
  ['Show this list', '?'],
] as const

export const ShortcutsDialog = ({ open, onOpenChange }: { open: boolean; onOpenChange(open: boolean): void }) => (
  <Dialog open={open} onOpenChange={onOpenChange}>
    <DialogContent>
      <DialogTitle>Keyboard shortcuts</DialogTitle>
      <DialogDescription>On a Mac, use Cmd for Ctrl and Option for Alt.</DialogDescription>
      <dl className="min-h-0 overflow-y-auto">
        {KEYS.map(([what, keys]) => (
          <div key={what} className="flex justify-between gap-4 border-t py-2"><dt>{what}</dt><dd className="font-mono text-sm">{keys}</dd></div>
        ))}
      </dl>
    </DialogContent>
  </Dialog>
)
