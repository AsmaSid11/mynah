import { loadConfig } from '../config'
import { settingsStore } from '../settings'
import { escalateRisk } from '../../shared/safety'
import { parsePlanResponse } from './parse'
import type { PromptContext } from './prompt'
import {
  isOllamaReachable,
  planWithGemini,
  planWithOllama,
  planWithOpenai,
  planWithSarvam,
  withEmptyCompletionRetry,
  type ProviderResponse
} from './providers'
import type {
  IntentPlan,
  LlmCapabilities,
  LlmProvider,
  PlannedCommand
} from '../../shared/types'

/** Ollama reachability is polled lazily and cached — it's a local socket check. */
let ollamaReachable = false

export async function refreshOllamaStatus(): Promise<void> {
  ollamaReachable = await isOllamaReachable(loadConfig())
}

function defaultModelFor(provider: LlmProvider): string {
  switch (provider) {
    case 'sarvam':
      return 'sarvam-105b'
    case 'ollama':
      return 'qwen2.5:7b'
    case 'openai':
      return 'gpt-4o-mini'
    case 'gemini':
      return 'gemini-2.0-flash'
  }
}

export function getLlmCapabilities(): LlmCapabilities {
  const config = loadConfig()

  const available: Record<LlmProvider, boolean> = {
    sarvam: Boolean(config.sarvamApiKey),
    ollama: ollamaReachable,
    openai: Boolean(config.openaiApiKey),
    gemini: Boolean(config.geminiApiKey)
  }

  let preferred: LlmProvider | null = null
  if (config.llmProvider === 'auto') {
    // Prefer the key the user already has (Sarvam), then local, then cloud.
    preferred =
      (['sarvam', 'ollama', 'openai', 'gemini'] as LlmProvider[]).find((p) => available[p]) ?? null
  } else {
    preferred = available[config.llmProvider] ? config.llmProvider : null
  }

  return {
    ...available,
    preferred,
    model: preferred ? (config.llmModel ?? defaultModelFor(preferred)) : null,
    autoRunSafe: config.autoRunSafe
  }
}

function promptContext(): PromptContext {
  const platform = process.platform
  return {
    platform,
    shell: platform === 'win32' ? 'powershell' : (process.env.SHELL ?? 'bash'),
    cwd: settingsStore.cwd
  }
}

async function callProvider(
  provider: LlmProvider,
  input: string,
  context: PromptContext
): Promise<ProviderResponse> {
  const config = loadConfig()
  switch (provider) {
    case 'sarvam':
      return planWithSarvam(input, context, config)
    case 'ollama':
      return planWithOllama(input, context, config)
    case 'openai':
      return planWithOpenai(input, context, config)
    case 'gemini':
      return planWithGemini(input, context, config)
  }
}

/**
 * Turns natural language into a safety-checked command plan.
 *
 * The model's own risk_level is advisory only: every command is re-classified
 * here with the shared heuristics, and destructive always wins.
 */
export async function planIntent(input: string): Promise<IntentPlan> {
  const trimmed = input.trim()
  if (!trimmed) throw new Error('Nothing to interpret')

  const caps = getLlmCapabilities()
  if (!caps.preferred) {
    throw new Error(
      'No LLM provider configured. Set SARVAM_API_KEY (or OPENAI_API_KEY / GEMINI_API_KEY, or run Ollama locally).'
    )
  }

  const context = promptContext()
  const startedAt = Date.now()
  const response = await withEmptyCompletionRetry(() =>
    callProvider(caps.preferred!, trimmed, context)
  )
  const raw = parsePlanResponse(response.text)

  const commands: PlannedCommand[] = raw.commands.map((entry) => {
    const assessment = escalateRisk(entry.command, entry.risk_level)
    return {
      command: entry.command,
      riskLevel: assessment.riskLevel,
      reason: assessment.reason,
      explanation: entry.explanation
    }
  })

  return {
    input: trimmed,
    commands,
    provider: caps.preferred,
    model: response.model,
    latencyMs: Date.now() - startedAt,
    notes: raw.notes,
    requiresConfirmation: commands.some((command) => command.riskLevel === 'destructive')
  }
}
