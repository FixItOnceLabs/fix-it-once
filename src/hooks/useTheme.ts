import { useEffect, useLayoutEffect, useState } from 'react'
import type { Theme, Remembered } from '@/platform/types'

/** Follows the system until the user picks light or dark. */
export function useTheme(store: Remembered<Theme>): [Theme, () => void] {
  const [chosen, setChosen] = useState(() => store.load())
  const [system, setSystem] = useState<Theme>(() => (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)')
    const follow = () => setSystem(query.matches ? 'dark' : 'light')
    query.addEventListener('change', follow)
    return () => query.removeEventListener('change', follow)
  }, [])
  const theme = chosen ?? system
  useLayoutEffect(() => { document.documentElement.dataset.theme = theme }, [theme])
  return [theme, () => {
    const next = theme === 'dark' ? 'light' : 'dark'
    setChosen(next)
    store.save(next)
  }]
}
