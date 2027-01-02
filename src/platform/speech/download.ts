import { spoken, type SpokenCode } from '@/core/speech'

/** Kept apart from the copy of the app itself, so a new version of the app doesn't throw the language packs away. */
const CACHE = 'tinyasr-packs'
/** Hugging Face's own copy, at one fixed version. Whatever arrives must also match the SHA-256 in core/speech.ts. */
const PACKS = 'https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models/'

export type Stop = 'offline' | 'changed'
export class Stopped extends Error { constructor(readonly reason: Stop) { super(reason) } }

const openCache = () => caches.open(CACHE).catch(() => undefined)
const packUrl = (code: SpokenCode) => `${PACKS}${spoken(code).pack}.tzf.gz`

export const isSaved = async (code: SpokenCode) => Boolean(await (await openCache())?.match(packUrl(code)).catch(() => undefined))

async function matches(bytes: Uint8Array<ArrayBuffer>, sha256: string) {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
  return [...hash].map((b) => b.toString(16).padStart(2, '0')).join('') === sha256
}

async function fetchBytes(url: string, size: number | undefined, onProgress?: (loaded: number) => void) {
  const parts: Uint8Array<ArrayBuffer>[] = []
  let loaded = 0
  onProgress?.(0)
  try {
    const answer = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' })
    if (!answer.ok || !answer.body) throw new Error(String(answer.status))
    for (const reader = answer.body.getReader(); ;) {
      const { done, value } = await reader.read()
      if (done) break
      loaded += value.length
      if (size && loaded > size) throw new Stopped('changed')
      parts.push(value)
      onProgress?.(loaded)
    }
  } catch (e) {
    throw e instanceof Stopped ? e : new Stopped('offline')
  }
  return new Uint8Array(await new Blob(parts).arrayBuffer())
}

/** Gets a file from this device, or else from the network, checks it, and keeps it. */
async function get(url: string, sha256: string, size?: number, onProgress?: (loaded: number) => void) {
  const cache = await openCache()
  const kept = await cache?.match(url).catch(() => undefined)
  if (kept) {
    const bytes = new Uint8Array(await kept.arrayBuffer())
    if (await matches(bytes, sha256)) return bytes
    await cache?.delete(url)
  }
  const bytes = await fetchBytes(url, size, onProgress)
  if (!(await matches(bytes, sha256))) throw new Stopped('changed')
  // With no room to keep it, it still works this time.
  await cache?.put(url, new Response(bytes)).catch(() => {})
  return bytes
}

const unpack = async (bytes: Uint8Array<ArrayBuffer>) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())

export async function getPack(code: SpokenCode, onProgress: (loaded: number) => void) {
  const { sha256, bytes, skips } = spoken(code), pack = await unpack(await get(packUrl(code), sha256, bytes, onProgress))
  if (skips) {
    const numbers = new DataView(pack.buffer)
    if (numbers.getFloat32(skips.at, true) !== skips.was) throw new Error('The language pack is not laid out as expected')
    numbers.setFloat32(skips.at, skips.now, true)
  }
  return pack
}

/** TinyASR itself, from commit 388ffb2 of github.com/dkaraush/tinyasr. These files come with the app.
 * The packed ones are gzip files under another name, because some servers unpack a .gz on the way. */
const ENGINE = {
  'tinyasr.wasm': 'feaf674f85b66ff80243397f3c10f103d5eef92ffae277490601ea45af2eb0e7',
  'tinyasr-relaxed.wasm': '02f5b68c069a71596817992adfdfeb1657e979b39fdb9463c48ecbef7acf1e1d',
  'tinyasr-mt.wasm': '80207fee72bef4b7302531f47707c33529e33c2d49f2e6cb9b9f227e8c91676e',
  'tinyasr-mt-relaxed.wasm': 'a129bb4e1eb5beabd3bdf544fc0491c7d3231d2f01aad5d1273eeb960dc4923f',
  'silero_vad.packed': '4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13',
  'tinylid.packed': '3c5a84e8ef21c8245f07a9fe1f3ea2c0bf1366b2a2db7ecc26668d491ecf8e79',
} as const

export async function getEngineFile(base: string, name: keyof typeof ENGINE) {
  const bytes = await get(new URL(name, base).href, ENGINE[name])
  return name.endsWith('.packed') ? unpack(bytes) : bytes
}
