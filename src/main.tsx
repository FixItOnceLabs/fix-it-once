import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'
import type { Name } from './core/names'
import { platform } from './platform'
import type { SavedNames } from './platform/types'

const toBook = (names: readonly Name[]) => new Map(names.map((n) => [n.name, n]))

/** Saved names are loaded first, so an early edit or undo can't overwrite them. */
async function start() {
  let saved: SavedNames = { names: [], series: [], current: '', backedUp: true }, blocked = false
  try {
    const slow = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Storage did not answer')), 3000))
    saved = await Promise.race([platform.names.load(), slow])
  } catch {
    blocked = true
  }
  const series = new Map(saved.series.map(([name, names]) => [name, toBook(names)]))
  const books = { names: toBook(saved.names), series, current: series.has(saved.current) ? saved.current : '' }
  createRoot(document.getElementById('root')!).render(
    <StrictMode><App platform={platform} savedBooks={books} backedUp={saved.backedUp} storageBlocked={blocked} /></StrictMode>,
  )
}

// Set by public/check.js when the browser is too old.
if (!(window as { fixOnceUnsupported?: boolean }).fixOnceUnsupported) void start()
