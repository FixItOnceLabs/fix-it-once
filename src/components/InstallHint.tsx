import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import type { Install, InstallOffer } from '@/platform/types'

export function InstallHint({ install, hasNames }: { install: Install; hasNames: boolean }) {
  const [offer, setOffer] = useState<InstallOffer>()
  // A function in state has to be wrapped, or React would call it.
  useEffect(() => install.watch((next) => setOffer(() => next)), [install])
  if (!offer) return null
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
      <p className="min-w-48 flex-1">
        <strong className="font-semibold">Install Fix It Once.</strong>{' '}
        {offer === 'by hand'
          ? <>Tap Share, then Add to Home Screen. {hasNames && 'The installed app starts with an empty name book, so back yours up first and import it there.'}</>
          : 'It opens like any other app, also without a connection.'}
      </p>
      {offer !== 'by hand' && <Button variant="outline" onClick={offer}>Install</Button>}
    </div>
  )
}
