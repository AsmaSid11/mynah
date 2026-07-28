import { config as loadDotenv } from 'dotenv'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import type { LlmProvider, SttEngine } from '../shared/types'

export type SttEnginePreference = SttEngine | 'auto'
export type LlmProviderPreference = LlmProvider | 'auto'

export interface AppConfig {
  sarvamApiKey: string | null
  /** auto | sarvam | whisper */
  sttEngine: SttEnginePreference
  /** Override root that contains bin/ and models/ for whisper.cpp. */
  whisperDir: string
  /** auto | sarvam | ollama | openai | gemini */
  llmProvider: LlmProviderPreference
  /** Explicit model id; null means provider default. */
  llmModel: string | null
  llmTimeoutMs: number
  ollamaHost: string
  openaiApiKey: string | null
  openaiBaseUrl: string
  geminiApiKey: string | null
  /** Auto-execute plans where every command is classified safe. */
  autoRunSafe: boolean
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

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (value === undefined) return fallback
  const normalized = value.trim().toLowerCase()
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false
  return fallback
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

  const providerRaw = (process.env.MYNAH_LLM_PROVIDER ?? 'auto').toLowerCase()
  const llmProvider: LlmProviderPreference = (
    ['sarvam', 'ollama', 'openai', 'gemini'] as string[]
  ).includes(providerRaw)
    ? (providerRaw as LlmProvider)
    : 'auto'

  const key = process.env.SARVAM_API_KEY?.trim() || null
  cached = {
    sarvamApiKey: key,
    sttEngine,
    whisperDir: defaultWhisperDir(),
    llmProvider,
    llmModel: process.env.MYNAH_LLM_MODEL?.trim() || null,
    llmTimeoutMs: Number(process.env.MYNAH_LLM_TIMEOUT_MS ?? 20_000),
    ollamaHost: process.env.OLLAMA_HOST?.trim() || 'http://127.0.0.1:11434',
    openaiApiKey: process.env.OPENAI_API_KEY?.trim() || null,
    openaiBaseUrl: process.env.OPENAI_BASE_URL?.trim() || 'https://api.openai.com/v1',
    geminiApiKey: process.env.GEMINI_API_KEY?.trim() || null,
    autoRunSafe: parseBoolean(process.env.MYNAH_AUTORUN_SAFE, true)
  }

  console.log(
    `[mynah] SARVAM_API_KEY ${key ? 'present (' + key.slice(0, 6) + '…)' : 'MISSING'}`
  )

  return cached
}
