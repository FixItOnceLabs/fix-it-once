import { mix, RATE } from '@/core/audio'
import { isIos } from '../device'
import type { Speech } from '../types'
import { isSaved } from './download'
import type { Answer, Job, Progress, Trouble } from './messages'

/** Above this, decoding a whole file at once could use up the memory. */
const WHOLE_LIMIT = 100_000_000

/** For the few formats that can only be decoded in one go, and only by the page. */
async function decodeWhole(file: File): Promise<Float32Array<ArrayBuffer> | undefined> {
  if (file.size > WHOLE_LIMIT) return undefined
  try {
    const sound = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(await file.arrayBuffer())
    const planes = new Float32Array(sound.length * sound.numberOfChannels)
    for (let c = 0; c < sound.numberOfChannels; c++) planes.set(sound.getChannelData(c), c * sound.length)
    return mix(planes, sound.numberOfChannels) as Float32Array<ArrayBuffer>
  } catch {
    return undefined
  }
}

const START_LIMIT = 20_000, MOST_THREADS = 4

/**
 * Extra threads for the engine. The page starts them, because Firefox can freeze when a worker starts another one.
 * Not on an iPhone or iPad: there they crash with "Out of bounds memory access" (seen in Safari 26.2).
 */
function startHelpers() {
  const count = self.crossOriginIsolated && !isIos ? Math.min(MOST_THREADS, navigator.hardwareConcurrency || 1) - 1 : 0
  return Array.from({ length: count }, () => {
    const worker = new Worker(new URL('./helper.ts', import.meta.url), { type: 'module' }), { port1, port2 } = new MessageChannel()
    worker.postMessage(port1, [port1])
    return { worker, port: port2 }
  })
}

type Result = Exclude<Answer, { type: 'progress' | 'trouble' }>

/** Runs one job in a worker of its own. Stopping it ends the worker at once. */
function run(job: Omit<Job, 'base' | 'helpers'>, stop: AbortSignal, onProgress?: (now: Progress) => void): Promise<Result | { trouble: Trouble }> {
  const once = (sound: Job['sound'], threads = true): Promise<Result | { trouble: Trouble }> => new Promise<Result | { trouble: Trouble }>((resolve, reject) => {
    stop.throwIfAborted()
    const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), helpers = threads ? startHelpers() : []
    let frozen: ReturnType<typeof setTimeout> | undefined
    const end = () => { clearTimeout(frozen); worker.terminate(); for (const helper of helpers) helper.worker.terminate(); stop.removeEventListener('abort', cancel) }
    const cancel = () => { end(); reject(stop.reason as Error) }
    stop.addEventListener('abort', cancel)
    // Extra threads are the one part that a browser can freeze or crash on. Without them it is only slower.
    const startAgain = () => { end(); resolve(once(sound, false)) }
    for (const helper of helpers) helper.worker.onerror = (e) => { e.preventDefault(); startAgain() }
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      clearTimeout(frozen)
      if (data.type === 'progress') {
        if (threads && data.progress.step === 'start') frozen = setTimeout(startAgain, START_LIMIT)
        return onProgress?.(data.progress)
      }
      end()
      resolve(data.type === 'trouble' ? { trouble: data.trouble } : data)
    }
    worker.onerror = (e) => { e.preventDefault(); end(); resolve({ trouble: /memory/i.test(e.message) ? 'memory' : 'broken' }) }
    const ports = helpers.map((helper) => helper.port)
    worker.postMessage({ ...job, sound, helpers: ports, base: new URL('tinyasr/', document.baseURI).href } satisfies Job, ports)
  })
  return (async () => {
    const first = await once(job.sound)
    if (!('trouble' in first) || first.trouble !== 'unreadable' || !(job.sound instanceof File)) return first
    const whole = await decodeWhole(job.sound)
    return whole ? once(whole) : first
  })()
}

/** Left behind only if the page dies during a job: leaving it normally clears this. */
const RUNNING = 'fix-it-once-listening'
const mark = (on: boolean) => { try { if (on) localStorage.setItem(RUNNING, '1'); else localStorage.removeItem(RUNNING) } catch { /* Only a hint is lost. */ } }
const left = (() => { try { return localStorage.getItem(RUNNING) !== null } catch { return false } })()
mark(false)
addEventListener('pagehide', () => mark(false))

export const speech: Speech = {
  stoppedLastTime: left,
  isSaved,
  async transcribe(file, { code, hints, strength }, stop, onProgress) {
    // Keeps a phone's screen on, because a sleeping phone stops the work.
    const awake = await navigator.wakeLock?.request('screen').catch(() => undefined)
    mark(true)
    try {
      const result = await run({ kind: 'transcribe', sound: file, code, hints: hints.join(' - '), strength }, stop, onProgress)
      return 'trouble' in result ? result.trouble : result.type === 'words' ? result.words : 'broken'
    } finally {
      mark(false)
      void awake?.release()
    }
  },
  async detect(file, stop) {
    const result = await run({ kind: 'detect', sound: file, code: 'en', hints: '', strength: 0 }, stop)
    if ('trouble' in result) return result.trouble
    return result.type === 'language' && result.code ? { code: result.code, sure: result.sure } : undefined
  },
}
