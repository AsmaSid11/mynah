/** Target sample rate for STT engines (Sarvam + Whisper). */
export const TARGET_SAMPLE_RATE = 16_000

/**
 * Linear-resamples Float32 PCM to `targetRate` and returns mono samples.
 */
export function resampleMono(
  input: Float32Array,
  inputRate: number,
  targetRate: number = TARGET_SAMPLE_RATE
): Float32Array {
  if (inputRate === targetRate) return input
  const ratio = inputRate / targetRate
  const outLength = Math.max(1, Math.round(input.length / ratio))
  const output = new Float32Array(outLength)
  for (let i = 0; i < outLength; i++) {
    const src = i * ratio
    const i0 = Math.floor(src)
    const i1 = Math.min(i0 + 1, input.length - 1)
    const t = src - i0
    output[i] = input[i0] * (1 - t) + input[i1] * t
  }
  return output
}

/** Encode mono Float32 PCM (-1..1) as 16-bit little-endian WAV. */
export function encodeWav(samples: Float32Array, sampleRate: number = TARGET_SAMPLE_RATE): ArrayBuffer {
  const dataLength = samples.length * 2
  const buffer = new ArrayBuffer(44 + dataLength)
  const view = new DataView(buffer)

  const writeString = (offset: number, value: string): void => {
    for (let i = 0; i < value.length; i++) view.setUint8(offset + i, value.charCodeAt(i))
  }

  writeString(0, 'RIFF')
  view.setUint32(4, 36 + dataLength, true)
  writeString(8, 'WAVE')
  writeString(12, 'fmt ')
  view.setUint32(16, 16, true) // PCM chunk size
  view.setUint16(20, 1, true) // audio format = PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true) // byte rate
  view.setUint16(32, 2, true) // block align
  view.setUint16(34, 16, true) // bits per sample
  writeString(36, 'data')
  view.setUint32(40, dataLength, true)

  let offset = 44
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
    offset += 2
  }

  return buffer
}

export interface MicSession {
  stream: MediaStream
  context: AudioContext
  analyser: AnalyserNode
  /** Flattened mono Float32 samples captured so far. */
  getSamples: () => Float32Array
  stop: () => Promise<Float32Array>
}

/**
 * Opens the default mic, routes through an AnalyserNode for the waveform,
 * and accumulates PCM via a ScriptProcessor (widely supported in Electron).
 */
export async function startMicSession(): Promise<MicSession> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true
    },
    video: false
  })

  const context = new AudioContext()
  const source = context.createMediaStreamSource(stream)
  const analyser = context.createAnalyser()
  analyser.fftSize = 2048
  analyser.smoothingTimeConstant = 0.7

  const chunks: Float32Array[] = []
  // ScriptProcessor is deprecated but still the most reliable PCM tap in Chromium/Electron
  // without AudioWorklet bundling complexity. Buffer size 4096 ≈ 85ms @ 48kHz.
  const processor = context.createScriptProcessor(4096, 1, 1)
  processor.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0)
    chunks.push(new Float32Array(input))
  }

  source.connect(analyser)
  analyser.connect(processor)
  // ScriptProcessor only fires while connected to the destination; mute it
  // so the user doesn't hear themselves.
  const mute = context.createGain()
  mute.gain.value = 0
  processor.connect(mute)
  mute.connect(context.destination)

  const flatten = (): Float32Array => {
    const total = chunks.reduce((sum, c) => sum + c.length, 0)
    const merged = new Float32Array(total)
    let offset = 0
    for (const chunk of chunks) {
      merged.set(chunk, offset)
      offset += chunk.length
    }
    return merged
  }

  return {
    stream,
    context,
    analyser,
    getSamples: flatten,
    stop: async () => {
      processor.disconnect()
      analyser.disconnect()
      source.disconnect()
      processor.onaudioprocess = null
      stream.getTracks().forEach((t) => t.stop())
      const samples = flatten()
      const rate = context.sampleRate
      await context.close().catch(() => undefined)
      return resampleMono(samples, rate, TARGET_SAMPLE_RATE)
    }
  }
}
