import { writeFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { loadConfig } from '../config'
import { settingsStore } from '../settings'
import type { SpeakResult, TtsCapabilities } from '../../shared/types'

const execFileAsync = promisify(execFile)
const SARVAM_TTS_URL = 'https://api.sarvam.ai/text-to-speech'

export function getTtsCapabilities(): TtsCapabilities {
  const config = loadConfig()
  const settings = settingsStore.get()
  const available = Boolean(config.sarvamApiKey) && config.ttsEnabled
  return {
    available,
    engine: available ? 'sarvam' : null,
    speaker: available ? config.ttsSpeaker : null,
    muted: settings.ttsMuted,
    enabled: settings.ttsEnabled && config.ttsEnabled
  }
}

/**
 * Synthesize via Sarvam Bulbul, then play through the OS sound API
 * (Windows SoundPlayer / afplay / aplay). Chromium's AudioContext is
 * unreliable for delayed confirmations in a frameless Electron HUD.
 */
export async function speakText(text: string): Promise<SpeakResult | null> {
  const config = loadConfig()
  const settings = settingsStore.get()
  if (!config.ttsEnabled || !settings.ttsEnabled) return null
  if (settings.ttsMuted) return null
  if (!config.sarvamApiKey) return null

  const cleaned = text.trim().slice(0, 2400)
  if (!cleaned) return null

  const startedAt = Date.now()
  const response = await fetch(SARVAM_TTS_URL, {
    method: 'POST',
    headers: {
      'api-subscription-key': config.sarvamApiKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      text: cleaned,
      target_language_code: config.ttsLanguage,
      model: 'bulbul:v3',
      speaker: config.ttsSpeaker,
      pace: 1.0,
      speech_sample_rate: '24000',
      output_audio_codec: 'wav'
    })
  })

  const bodyText = await response.text()
  if (!response.ok) {
    throw new Error(`Sarvam TTS HTTP ${response.status}: ${bodyText.slice(0, 240)}`)
  }

  const json = JSON.parse(bodyText) as { audios?: string[] }
  const audioBase64 = json.audios?.[0]
  if (!audioBase64) throw new Error('Sarvam TTS returned no audio')

  const wav = Buffer.from(audioBase64, 'base64')
  await playWavNative(wav)

  return {
    text: cleaned,
    played: true,
    durationMs: Date.now() - startedAt,
    bytes: wav.byteLength
  }
}

async function playWavNative(wav: Buffer): Promise<void> {
  const path = join(tmpdir(), `mynah-tts-${Date.now()}-${Math.random().toString(36).slice(2)}.wav`)
  writeFileSync(path, wav)

  try {
    if (process.platform === 'win32') {
      // System.Media.SoundPlayer uses the Windows default playback device —
      // same path as Media Player, not Chromium's audio stack.
      const escaped = path.replace(/'/g, "''")
      await execFileAsync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NoLogo',
          '-Command',
          `$p = New-Object System.Media.SoundPlayer -ArgumentList '${escaped}'; $p.Load(); $p.PlaySync()`
        ],
        { windowsHide: true, timeout: 60_000 }
      )
    } else if (process.platform === 'darwin') {
      await execFileAsync('afplay', [path], { timeout: 60_000 })
    } else {
      await execFileAsync('aplay', ['-q', path], { timeout: 60_000 })
    }
  } finally {
    try {
      unlinkSync(path)
    } catch {
      // Temp cleanup is best-effort.
    }
  }
}

/** Build a short spoken confirmation from a finished command sequence. */
export function buildSpokenSummary(args: {
  input?: string | null
  commands: string[]
  exitCode: number | null
  success: boolean
  aborted?: boolean
}): string {
  const { commands, exitCode, success, aborted, input } = args
  if (commands.length === 0) return 'Nothing to run.'

  const first = commands[0]
  const short = (command: string): string =>
    command.length > 48 ? `${command.slice(0, 45)}…` : command

  if (aborted) {
    return `Stopped early. ${short(first)} failed.`
  }

  if (!success) {
    return `Failed with exit ${exitCode ?? 1}. ${short(first)}.`
  }

  if (commands.length === 1) {
    if (/^git status\b/i.test(first)) return 'Showing git status.'
    if (/^git (log|show)\b/i.test(first)) return 'Showing git history.'
    if (/^git push\b/i.test(first)) return 'Pushed to remote.'
    if (/^git commit\b/i.test(first)) return 'Commit created.'
    if (/^npm (run |start|test)/i.test(first)) return 'Command finished successfully.'
    if (/Remove-Item|rm\s|del\s/i.test(first)) return 'Deletion completed.'
    return `Done. ${short(first)}.`
  }

  if (input && /push/i.test(input) && commands.some((c) => /^git push\b/i.test(c))) {
    return `Finished ${commands.length} steps. Pushed successfully.`
  }

  return `Finished ${commands.length} steps successfully.`
}
