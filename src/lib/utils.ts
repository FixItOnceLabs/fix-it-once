import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs))

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** 9.25 -> "00:09.2", 3700 -> "1:01:40.0" */
export function clock(seconds: number, tenths = true): string {
  const t = Math.floor(seconds * 10) / 10, pad = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60)
  return `${h ? `${h}:` : ''}${pad(m)}:${pad(Math.floor(t % 60))}${tenths ? `.${Math.round(t * 10) % 10}` : ''}`
}

export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString('en')} ${n === 1 ? one : many}`

/** 1000 -> "1 second", -250 -> "0.25 seconds" */
export const seconds = (ms: number) => `${Math.abs(ms) / 1000} ${Math.abs(ms) === 1000 ? 'second' : 'seconds'}`
