import { loadConfig } from '../config'
import { transcribeWithSarvam } from './sarvam'
import { isWhisperAvailable, transcribeWithWhisper } from './whisper'
import type { SttCapabilities, SttEngine, TranscribeResult } from '../../shared/types'

export function getSttCapabilities(): SttCapabilities {
  const config = loadConfig()
  const sarvam = Boolean(config.sarvamApiKey)
  const whisper = isWhisperAvailable(config)

  let preferred: SttEngine | null = null
  if (config.sttEngine === 'sarvam') {
    preferred = sarvam ? 'sarvam' : null
  } else if (config.sttEngine === 'whisper') {
    preferred = whisper ? 'whisper' : null
  } else {
    // auto: prefer Sarvam for Hinglish, fall back to Whisper offline
    preferred = sarvam ? 'sarvam' : whisper ? 'whisper' : null
  }

  return { sarvam, whisper, preferred }
}

/**
 * Routes audio to Sarvam or Whisper based on config. On auto mode, falls
 * back to the other engine if the preferred one fails.
 */
export async function transcribeAudio(audio: ArrayBuffer): Promise<TranscribeResult> {
  const config = loadConfig()
  const caps = getSttCapabilities()

  if (!caps.preferred) {
    throw new Error(
      'No STT engine available. Set SARVAM_API_KEY in .env and/or run `npm run setup:whisper`.'
    )
  }

  const trySarvam = async (): Promise<TranscribeResult> => transcribeWithSarvam(audio, config)
  const tryWhisper = async (): Promise<TranscribeResult> => transcribeWithWhisper(audio, config)

  if (caps.preferred === 'sarvam') {
    try {
      return await trySarvam()
    } catch (error) {
      if (caps.whisper) {
        console.warn('[mynah] Sarvam STT failed, falling back to Whisper:', error)
        return tryWhisper()
      }
      throw error
    }
  }

  try {
    return await tryWhisper()
  } catch (error) {
    if (caps.sarvam) {
      console.warn('[mynah] Whisper STT failed, falling back to Sarvam:', error)
      return trySarvam()
    }
    throw error
  }
}
