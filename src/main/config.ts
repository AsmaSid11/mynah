import { config as loadDotenv } from 'dotenv'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { SttEngine } from '../shared/types'

export type SttEnginePreference = SttEngine | 'auto'

export interface AppConfig {
  sarvamApiKey: string | null
  /** auto | sarvam | whisper */
  sttEngine: SttEnginePreference
  /** Override root that contains bin/ and models/ for whisper.cpp. */
  whisperDir: string
}

function resolveEnvPath(): string | null {
  // Prefer the project root in dev. app.getAppPath() can point at out/main
  // under electron-vite, which has no .env.
  const candidates = [
    join(process.cwd(), '.env'),
    join(app.getAppPath(), '..', '..', '.env'),
    join(app.getAppPath(), '.env'),
    join(app.getPath('userData'), '.env')
  ]
  return candidates.find((path) => existsSync(path)) ?? null
}

function defaultWhisperDir(): string {
  if (process.env.MYNAH_WHISPER_DIR) return process.env.MYNAH_WHISPER_DIR
  if (app.isPackaged) {
    return join(process.resourcesPath, 'whisper')
  }
  // Dev: always resolve from cwd so it works regardless of app.getAppPath().
  return join(process.cwd(), 'resources', 'whisper')
}

let cached: AppConfig | null = null

export function loadConfig(): AppConfig {
  if (cached) return cached

  const envPath = resolveEnvPath()
  if (envPath) {
    // override: true so a newly filled .env wins over empty shell vars
    const result = loadDotenv({ path: envPath, override: true })
    const loaded = result.parsed ? Object.keys(result.parsed).length : 0
    console.log(`[mynah] loaded .env from ${envPath} (${loaded} keys)`)
  } else {
    loadDotenv({ override: true })
    console.warn('[mynah] no .env file found (cwd=' + process.cwd() + ')')
  }

  const engineRaw = (process.env.MYNAH_STT_ENGINE ?? 'auto').toLowerCase()
  const sttEngine: SttEnginePreference =
    engineRaw === 'sarvam' || engineRaw === 'whisper' ? engineRaw : 'auto'

  const key = process.env.SARVAM_API_KEY?.trim() || null
  cached = {
    sarvamApiKey: key,
    sttEngine,
    whisperDir: defaultWhisperDir()
  }

  console.log(
    `[mynah] SARVAM_API_KEY ${key ? 'present (' + key.slice(0, 6) + '…)' : 'MISSING'}`
  )

  return cached
}
