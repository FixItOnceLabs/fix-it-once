import { ALL_FORMATS, AudioSampleSink, BlobSource, Input } from 'mediabunny'
import { mix, RATE, Resampler } from '@/core/audio'

export interface Sound { /** In seconds. */ duration: number; pieces: AsyncIterable<Float32Array> | Iterable<Float32Array> }
export class NoSound extends Error {}
/** The page may still manage: a browser can sometimes play what it won't decode here. */
export class Undecodable extends Error {}

const PIECE = 5 * RATE

/** Reads the sound of a video or audio file bit by bit, so a long one doesn't have to fit in memory. */
export async function readSound(file: File): Promise<Sound> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) })
  const track = await input.getPrimaryAudioTrack().catch(() => { throw new Undecodable() })
  if (!track) throw new NoSound()
  if (!(await track.canDecode().catch(() => false))) throw new Undecodable()
  return { duration: await track.computeDuration(), pieces: join(decode(new AudioSampleSink(track))) }
}

async function* decode(sink: AudioSampleSink) {
  let resampler: Resampler | undefined, written = 0
  for await (const sample of sink.samples()) {
    const frames = sample.numberOfFrames, channels = sample.numberOfChannels, from = sample.sampleRate
    const planes = new Float32Array(frames * channels)
    for (let c = 0; c < channels; c++) sample.copyTo(planes.subarray(c * frames, (c + 1) * frames), { planeIndex: c, format: 'f32-planar' })
    const missing = Math.round((sample.timestamp - written / from) * from)
    sample.close()
    if (resampler?.from !== from) {
      if (resampler) { yield resampler.push(new Float32Array(0), true); written = Math.round((written / resampler.from) * from) }
      resampler = new Resampler(from)
    }
    // Sound that starts late or has a hole in it is filled with silence, so the times stay right.
    for (let left = missing > from / 20 ? missing : 0; left > 0; left -= from) {
      const silence = Math.min(left, from)
      yield resampler.push(new Float32Array(silence))
      written += silence
    }
    yield resampler.push(mix(planes, channels))
    written += frames
  }
  if (resampler) yield resampler.push(new Float32Array(0), true)
}

async function* join(sounds: AsyncIterable<Float32Array>) {
  let parts: Float32Array[] = [], length = 0
  const all = () => {
    const whole = new Float32Array(length)
    let at = 0
    for (const part of parts) { whole.set(part, at); at += part.length }
    parts = []; length = 0
    return whole
  }
  for await (const part of sounds) {
    parts.push(part)
    length += part.length
    if (length >= PIECE) yield all()
  }
  if (length) yield all()
}

export const fromSamples = (samples: Float32Array): Sound => ({
  duration: samples.length / RATE,
  pieces: Array.from({ length: Math.ceil(samples.length / PIECE) }, (_, i) => samples.subarray(i * PIECE, (i + 1) * PIECE)),
})
