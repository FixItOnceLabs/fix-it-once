import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import './index.css'
import { platform } from './platform'

/** Saved words are loaded first, so an early edit or undo can't overwrite them. */
async function start() {
  let words: [string, string][] = [], blocked = false
  try {
    const slow = new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Storage did not answer')), 3000))
    words = await Promise.race([platform.words.load(), slow])
  } catch {
    blocked = true
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode><App platform={platform} savedWords={new Map(words)} storageBlocked={blocked} /></StrictMode>,
  )
}

// Set by public/check.js when the browser is too old.
if (!(window as { fixOnceUnsupported?: boolean }).fixOnceUnsupported) void start()
