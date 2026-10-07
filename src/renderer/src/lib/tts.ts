/**
 * Plays base64 WAV audio returned by the TTS IPC.
 *
 * Uses Web Audio API (decode + BufferSource) which is more reliable in
 * Electron than HTMLAudioElement for programmatically triggered speech.
 * An AudioContext is unlocked on the first user gesture as a belt-and-suspenders
 * complement to the main-process autoplay-policy switch.
 */

let sharedCtx: AudioContext | null = null

function getAudioContext(): AudioContext {
  if (!sharedCtx || sharedCtx.state === 'closed') {
    sharedCtx = new AudioContext()
  }
  return sharedCtx
}

/** Call from any pointer/key handler so later TTS can play without a gesture. */
export function unlockAudio(): void {
  const ctx = getAudioContext()
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => undefined)
  }
}

if (typeof window !== 'undefined') {
  const unlock = (): void => unlockAudio()
  window.addEventListener('pointerdown', unlock, { once: true, capture: true })
  window.addEventListener('keydown', unlock, { once: true, capture: true })
}

function decodeBase64(audioBase64: string): ArrayBuffer {
  const cleaned = audioBase64.includes(',')
    ? audioBase64.slice(audioBase64.indexOf(',') + 1)
    : audioBase64
  const binary = atob(cleaned)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return bytes.buffer
}

export async function playSpeakResult(
  result: { audioBase64: string; mimeType: string } | null,
  muted: boolean
): Promise<{ played: boolean; reason?: string }> {
  if (muted) return { played: false, reason: 'muted' }
  if (!result?.audioBase64) return { played: false, reason: 'no-audio' }

  const ctx = getAudioContext()
  if (ctx.state === 'suspended') {
    try {
      await ctx.resume()
    } catch {
      return { played: false, reason: 'audio-context-suspended' }
    }
  }

  try {
    const buffer = await ctx.decodeAudioData(decodeBase64(result.audioBase64).slice(0))
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)
    await new Promise<void>((resolve, reject) => {
      source.onended = () => resolve()
      try {
        source.start(0)
      } catch (error) {
        reject(error)
      }
    })
    return { played: true }
  } catch (error) {
    // Fallback: HTMLAudioElement — helps if decodeAudioData rejects the WAV.
    try {
      const bytes = new Uint8Array(decodeBase64(result.audioBase64))
      const blob = new Blob([bytes], { type: result.mimeType || 'audio/wav' })
      const url = URL.createObjectURL(blob)
      const audio = new Audio(url)
      audio.volume = 1
      await audio.play()
      await new Promise<void>((resolve) => {
        audio.onended = () => resolve()
        audio.onerror = () => resolve()
      })
      URL.revokeObjectURL(url)
      return { played: true }
    } catch (fallbackError) {
      const message =
        fallbackError instanceof Error
          ? fallbackError.message
          : error instanceof Error
            ? error.message
            : 'playback-failed'
      return { played: false, reason: message }
    }
  }
}

/** Local fallback summary builder (mirrors main TTS helper). */
export function buildClientSpokenSummary(args: {
  input?: string | null
  commands: string[]
  exitCode: number | null
  success: boolean
  aborted?: boolean
}): string {
  const { commands, exitCode, success, aborted } = args
  if (commands.length === 0) return 'Nothing to run.'
  const first = commands[0]
  const short = first.length > 48 ? `${first.slice(0, 45)}…` : first
  if (aborted) return `Stopped early. ${short} failed.`
  if (!success) return `Failed with exit ${exitCode ?? 1}. ${short}.`
  if (commands.length === 1) {
    if (/^git status\b/i.test(first)) return 'Showing git status.'
    if (/^git push\b/i.test(first)) return 'Pushed to remote.'
    if (/^git commit\b/i.test(first)) return 'Commit created.'
    return `Done. ${short}.`
  }
  return `Finished ${commands.length} steps successfully.`
}
