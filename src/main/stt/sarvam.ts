import type { AppConfig } from '../config'
import type { SttEngine, TranscribeResult } from '../../shared/types'

const SARVAM_URL = 'https://api.sarvam.ai/speech-to-text'
/** Codemix preserves Hinglish / English-Hindi code-switching as spoken. */
const SARVAM_MODEL = 'saaras:v3'
const SARVAM_MODE = 'codemix'

export async function transcribeWithSarvam(
  audio: ArrayBuffer,
  config: AppConfig
): Promise<TranscribeResult> {
  if (!config.sarvamApiKey) {
    throw new Error('SARVAM_API_KEY is not set. Add it to .env (see .env.example).')
  }

  const startedAt = Date.now()

  const form = new FormData()
  form.append('file', new Blob([new Uint8Array(audio)], { type: 'audio/wav' }), 'recording.wav')
  form.append('model', SARVAM_MODEL)
  form.append('mode', SARVAM_MODE)
  form.append('language_code', 'unknown')

  const response = await fetch(SARVAM_URL, {
    method: 'POST',
    headers: {
      'api-subscription-key': config.sarvamApiKey
    },
    body: form
  })

  const bodyText = await response.text()
  if (!response.ok) {
    throw new Error(`Sarvam STT HTTP ${response.status}: ${bodyText.slice(0, 300)}`)
  }

  const json = JSON.parse(bodyText) as {
    transcript?: string
    language_code?: string | null
  }

  const transcript = (json.transcript ?? '').trim()
  if (!transcript) {
    throw new Error('Sarvam returned an empty transcript')
  }

  return {
    transcript,
    engine: 'sarvam' satisfies SttEngine,
    languageCode: json.language_code ?? null,
    durationMs: Date.now() - startedAt
  }
}
