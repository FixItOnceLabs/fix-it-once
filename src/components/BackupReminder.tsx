import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

export const BackupReminder = ({ className, onBackUp }: { className?: string; onBackUp(): void }) => (
  <div className={cn('flex flex-wrap items-center justify-between gap-3 rounded-xl border border-muted-foreground bg-background px-4 py-3', className)}>
    <p className="min-w-48 flex-1"><strong className="font-semibold">Back up your name book.</strong> The latest changes are only in this browser.</p>
    <Button variant="outline" onClick={onBackUp}>Back up now</Button>
  </div>
)
