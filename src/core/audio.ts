/** What speech-to-text listens to: one channel, 16,000 samples a second. */
export const RATE = 16_000

const REACH = 16, STEPS = 256

/** Changes the sample rate of sound that arrives in pieces. Nothing above half the new rate is left to cause noise. */
export class Resampler {
  private rest = new Float32Array(0)
  /** Where the next output sample falls, counted in input samples from the start of `rest`. */
  private at = 0
  private readonly step: number
  private readonly reach: number
  private readonly kernel: Float32Array

  constructor(readonly from: number, to = RATE) {
    this.step = from / to
    const wide = Math.max(1, this.step)
    this.reach = Math.ceil(REACH * wide)
    // One side of a sinc under a cosine window.
    this.kernel = Float32Array.from({ length: REACH * STEPS + 2 }, (_, i) => {
      const x = i / STEPS
      return x >= REACH ? 0 : ((x ? Math.sin(Math.PI * x) / (Math.PI * x) : 1) * (0.5 + 0.5 * Math.cos((Math.PI * x) / REACH))) / wide
    })
  }

  /** `last` gives out what is left, as if silence followed. */
  push(samples: Float32Array, last = false): Float32Array {
    if (this.step === 1) return samples
    const { reach, step, kernel } = this, scale = STEPS / Math.max(1, step)
    const sound = new Float32Array(this.rest.length + samples.length + (last ? reach : 0))
    sound.set(this.rest)
    sound.set(samples, this.rest.length)
    const count = Math.max(0, Math.ceil((sound.length - reach - this.at) / step)), out = new Float32Array(count)
    for (let n = 0; n < count; n++) {
      const at = this.at + n * step
      let sum = 0
      for (let i = Math.max(0, Math.ceil(at - reach)), end = Math.min(sound.length - 1, Math.floor(at + reach)); i <= end; i++) {
        const x = Math.abs(i - at) * scale, k = x | 0
        if (k <= REACH * STEPS) sum += sound[i]! * (kernel[k]! + (kernel[k + 1]! - kernel[k]!) * (x - k))
      }
      out[n] = sum
    }
    const next = this.at + count * step, drop = Math.min(sound.length, Math.max(0, Math.floor(next) - reach))
    this.rest = sound.slice(drop)
    this.at = next - drop
    return out
  }
}

/** Mixes channels that follow one another in `planes` into one. Broken samples become silence, and nothing is louder than full scale. */
export function mix(planes: Float32Array, channels: number): Float32Array {
  const frames = planes.length / channels, out = new Float32Array(frames)
  for (let c = 0; c < channels; c++) for (let i = 0; i < frames; i++) out[i]! += planes[c * frames + i]! / channels
  for (let i = 0; i < frames; i++) out[i] = Number.isFinite(out[i]) ? Math.max(-1, Math.min(1, out[i]!)) : 0
  return out
}
