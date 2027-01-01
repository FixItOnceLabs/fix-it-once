import { useEffect, useRef } from 'react'

type Action = 'open' | 'export' | 'undo' | 'play' | 'help' | 'next' | 'previous' | 'use' | 'skip'

function actionFor(e: KeyboardEvent): Action | undefined {
  const typing = e.target instanceof HTMLTextAreaElement || (e.target instanceof HTMLInputElement && e.target.type === 'text')
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey) {
    const key = e.key.toLowerCase()
    return key === 'o' ? 'open' : key === 's' ? 'export' : key === 'z' && !typing ? 'undo' : undefined
  }
  // e.code, because Option changes the letter on a Mac.
  if (e.altKey && !e.ctrlKey && !e.metaKey) {
    switch (e.code) {
      case 'KeyP': return 'play'
      case 'ArrowDown': return 'next'
      case 'ArrowUp': return 'previous'
      case 'Enter': case 'NumpadEnter': return typing ? undefined : 'use'
      case 'Backspace': return typing ? undefined : 'skip'
    }
    return undefined
  }
  return e.key === '?' && !typing ? 'help' : undefined
}

export function useShortcuts(actions: Record<Action, () => void>) {
  const latest = useRef(actions)
  latest.current = actions
  useEffect(() => {
    const press = (e: KeyboardEvent) => {
      if (e.repeat || document.querySelector('[role=dialog]')) return
      const action = actionFor(e)
      if (!action) return
      e.preventDefault()
      // End any edit first, so an export or a move includes it.
      if (action !== 'play' && e.target instanceof HTMLTextAreaElement) e.target.blur()
      setTimeout(() => latest.current[action]())
    }
    addEventListener('keydown', press)
    return () => removeEventListener('keydown', press)
  }, [])
}
