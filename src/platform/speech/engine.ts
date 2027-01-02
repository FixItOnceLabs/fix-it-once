import { Cutter, RATE } from '@/core/audio'
import { addPiece, type Word } from '@/core/speech'
import { getEngineFile } from './download'
import type { HelperStart } from './helper'

interface Exports {
  memory?: WebAssembly.Memory
  __tls_size?: WebAssembly.Global
  tinyasr_alloc(bytes: number): number
  tinyasr_dealloc(at: number, bytes: number): void
  tinyasr_web_parallel_for(): number
  tinyasr_web_task(task: number, context: number, i: number): void
  tinyasr_load(model: number, size: number, vad: number, vadSize: number, error: number, errorSize: number): number
  tinyasr_set_parallel_for(models: number, run: number, user: number, threads: number): void
  tinyasr_file_new(models: number, language: number, beam: number, error: number, errorSize: number): number
  tinyasr_file_set_context(file: number, title: number, description: number, caption: number, score: number): void
  tinyasr_file_push(file: number, sound: number, samples: number): void
  tinyasr_file_finish(file: number): void
  tinyasr_file_next(file: number): number
  tinyasr_file_free(file: number): void
  tinylid_load(model: number, size: number): number
  tinylid_set_vad(model: number, vad: number, size: number): number
  tinylid_detect(model: number, sound: number, samples: number, candidates: number, out: number, outSize: number, sure: number): number
}

const STACK = 1 << 20
/** Hints do nothing with a narrower search. */
const BEAM = 4
const now = () => performance.now() / 1000

/** TinyASR's WebAssembly build, as its own web page uses it. It lives as long as the worker that started it. */
export class Engine {
  private constructor(private readonly ex: Exports, private readonly memory: WebAssembly.Memory, private readonly threads: number) {}

  static async start(base: string, helpers: readonly MessagePort[]): Promise<Engine> {
    const pick = async (kind: 'tinyasr' | 'tinyasr-mt') => {
      const fast = await getEngineFile(base, `${kind}-relaxed.wasm`)
      return WebAssembly.compile(WebAssembly.validate(fast) ? fast : await getEngineFile(base, `${kind}.wasm`))
    }
    if (helpers.length) {
      const engine = await Engine.startThreads(await pick('tinyasr-mt'), helpers).catch(() => undefined)
      if (engine) return engine
    }
    const ex = (await WebAssembly.instantiate(await pick('tinyasr'), { env: { now } })).exports as unknown as Exports
    return new Engine(ex, ex.memory!, 1)
  }

  private static async startThreads(mod: WebAssembly.Module, helpers: readonly MessagePort[]) {
    const memory = new WebAssembly.Memory({ initial: 1024, maximum: 16384, shared: true })
    // Step number, parts in it, next part, helpers done, task, context.
    const control = new Int32Array(new SharedArrayBuffer(64))
    const parallel_for = (n: number, task: number, context: number) => {
      control[1] = n; control[4] = task; control[5] = context
      Atomics.store(control, 2, 0); Atomics.store(control, 3, 0)
      Atomics.add(control, 0, 1)
      Atomics.notify(control, 0)
      for (let i; (i = Atomics.add(control, 2, 1)) < n;) ex.tinyasr_web_task(task, context, i)
      for (let k = 0, done; (done = Atomics.load(control, 3)) < helpers.length; k++) if (k > 2000) Atomics.wait(control, 3, done, 1)
    }
    const ex = (await WebAssembly.instantiate(mod, { env: { memory, now, parallel_for } })).exports as unknown as Exports
    await Promise.all(helpers.map((helper) => new Promise((resolve, reject) => {
      helper.onmessage = resolve
      setTimeout(reject, 10_000)
      helper.postMessage({ mod, memory, control, top: ex.tinyasr_alloc(STACK) + STACK, tls: ex.tinyasr_alloc(ex.__tls_size!.value) } satisfies HelperStart)
    })))
    return new Engine(ex, memory, helpers.length + 1)
  }

  private put(bytes: Uint8Array) {
    const at = this.ex.tinyasr_alloc(bytes.length)
    if (!at) throw new RangeError('Out of memory')
    new Uint8Array(this.memory.buffer).set(bytes, at)
    return at
  }
  private putText = (text: string) => this.put(new TextEncoder().encode(`${text}\0`))
  private with<T>(bytes: Uint8Array, use: (at: number) => T): T {
    const at = this.put(bytes)
    try { return use(at) } finally { this.ex.tinyasr_dealloc(at, bytes.length) }
  }
  private text(at: number) {
    const memory = new Uint8Array(this.memory.buffer)
    // Copied, because a decoder won't read memory that is shared between threads.
    return new TextDecoder().decode(memory.slice(at, memory.indexOf(0, at)))
  }
  private bytes = (sound: Float32Array) => new Uint8Array(sound.buffer, sound.byteOffset, sound.byteLength)

  /**
   * Starts on a recording. Give it the sound piece by piece, then `undefined`; each time it adds the new words to `words`.
   * With `short`, TinyASR starts afresh every few seconds, because in some languages it leaves out most of a long recording.
   */
  listen(pack: Uint8Array, vad: Uint8Array, language: string, hints: string, strength: number, short: boolean, words: Word[]) {
    const { ex } = this, error = ex.tinyasr_alloc(512)
    const must = (made: number) => { if (!made) throw new Error(this.text(error)); return made }
    const models = must(this.with(pack, (p) => this.with(vad, (v) => ex.tinyasr_load(p, pack.length, v, vad.length, error, 512))))
    if (this.threads > 1) ex.tinyasr_set_parallel_for(models, ex.tinyasr_web_parallel_for(), 0, this.threads)
    const code = this.putText(language), names = hints && strength > 0 ? this.putText(hints) : 0
    const open = () => {
      const file = must(ex.tinyasr_file_new(models, code, BEAM, error, 512))
      if (names) ex.tinyasr_file_set_context(file, names, 0, 0, strength)
      return file
    }
    const hear = (file: number, sound?: Float32Array) => {
      if (sound) this.with(this.bytes(sound), (at) => ex.tinyasr_file_push(file, at, sound.length))
      else ex.tinyasr_file_finish(file)
      const heard: Word[] = []
      for (let at; (at = ex.tinyasr_file_next(file));) heard.push(...JSON.parse(this.text(at)) as Word[])
      return heard
    }
    if (!short) {
      const file = open()
      return (sound?: Float32Array) => { words.push(...hear(file, sound)) }
    }
    const cutter = new Cutter()
    let from = 0
    return (sound?: Float32Array) => {
      for (const piece of sound ? cutter.push(sound) : cutter.push()) {
        const file = open(), heard = [...hear(file, piece), ...hear(file)]
        ex.tinyasr_file_free(file)
        addPiece(words, heard.map((w) => ({ ...w, start: w.start + from, end: w.end + from })))
        from += piece.length / RATE
      }
    }
  }

  /** Says which of the languages is spoken, and how sure that is from 0 to 1. Undefined if nobody speaks. */
  detect(model: Uint8Array, vad: Uint8Array, sound: Float32Array, languages: readonly string[]) {
    const { ex } = this, out = ex.tinyasr_alloc(32), sure = ex.tinyasr_alloc(4)
    const lid = this.with(model, (at) => ex.tinylid_load(at, model.length))
    if (!lid) throw new Error('The language model did not load')
    this.with(vad, (at) => ex.tinylid_set_vad(lid, at, vad.length))
    const found = this.with(this.bytes(sound), (at) => ex.tinylid_detect(lid, at, sound.length, this.putText(languages.join()), out, 32, sure))
    return found === 1 ? { code: this.text(out), sure: new Float32Array(this.memory.buffer, sure, 1)[0]! } : undefined
  }
}
