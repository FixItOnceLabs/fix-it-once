import { RATE } from '@/core/audio'
import { isSpoken, spoken, SPOKEN, type Word } from '@/core/speech'
import { getEngineFile, getPack, Stopped } from './download'
import { Engine } from './engine'
import type { Answer, Job, Progress, Trouble } from './messages'
import { fromSamples, NoSound, readSound, Undecodable, type Sound } from './sound'

const answer = (message: Answer) => postMessage(message)
const progress = (now: Progress) => answer({ type: 'progress', progress: now })

/** A minute and a half usually holds the 30 seconds of speech that are listened to, also after an intro with music. */
const DETECT_FROM = 90

async function transcribe({ base, code, hints, strength, helpers }: Job, sound: Sound) {
  const total = spoken(code).bytes
  let shown = 0
  const pack = await getPack(code, (loaded) => {
    if (loaded && loaded - shown < total / 200 && loaded < total) return
    shown = loaded
    progress({ step: 'download', loaded, total })
  })
  progress({ step: 'start' })
  const vad = await getEngineFile(base, 'silero_vad.packed'), engine = await Engine.start(base, helpers)
  const words: Word[] = [], hear = engine.listen(pack, vad, code, hints, strength, Boolean(spoken(code).skips), words)
  let done = 0
  const add = (piece?: Float32Array) => {
    hear(piece)
    done += (piece?.length ?? 0) / RATE
    progress({ step: 'listen', done: Math.min(done, sound.duration), total: sound.duration, heard: words.slice(-12).map((w) => (w.join ? '' : ' ') + w.text).join('').trim() })
  }
  for await (const piece of sound.pieces) add(piece)
  if (!done) throw new NoSound()
  add()
  answer({ type: 'words', words })
}

async function detect({ base, helpers }: Job, sound: Sound) {
  const start = new Float32Array(Math.ceil(Math.min(DETECT_FROM, sound.duration + 6)) * RATE)
  let length = 0
  for await (const piece of sound.pieces) {
    const room = start.length - length
    start.set(piece.subarray(0, room), length)
    length += Math.min(room, piece.length)
    if (length === start.length) break
  }
  const [vad, model] = await Promise.all([getEngineFile(base, 'silero_vad.packed'), getEngineFile(base, 'tinylid.packed')])
  progress({ step: 'start' })
  const engine = await Engine.start(base, helpers)
  const found = engine.detect(model, vad, start.subarray(0, length), Object.keys(SPOKEN))
  answer({ type: 'language', code: isSpoken(found?.code) ? found.code : undefined, sure: found?.sure ?? 0 })
}

const reason = (e: unknown): Trouble =>
  e instanceof Stopped ? e.reason
    : e instanceof NoSound ? 'no sound'
      : e instanceof Undecodable ? 'unreadable'
        : e instanceof RangeError || /memory|allocation/i.test(String(e)) ? 'memory' : 'broken'

onmessage = async ({ data: job }: MessageEvent<Job>) => {
  try {
    const sound = job.sound instanceof Float32Array ? fromSamples(job.sound) : await readSound(job.sound)
    await (job.kind === 'detect' ? detect(job, sound) : transcribe(job, sound))
  } catch (e) {
    console.warn('Speech-to-text stopped:', e)
    answer({ type: 'trouble', trouble: reason(e) })
  }
}
