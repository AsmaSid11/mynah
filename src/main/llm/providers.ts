import type { AppConfig } from '../config'
import { buildSystemPrompt, buildUserPrompt, PLAN_SCHEMA, type PromptContext } from './prompt'

/** Raw model text plus the model id that produced it. */
export interface ProviderResponse {
  text: string
  model: string
}

const EMPTY_COMPLETION_ERROR = /returned an empty completion/i

async function postJson(
  url: string,
  headers: Record<string, string>,
  body: unknown,
  timeoutMs: number
): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
      signal: controller.signal
    })
    const text = await response.text()
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`)
    }
    return JSON.parse(text)
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error(`Model request timed out after ${timeoutMs}ms`)
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

interface OpenAiChatResponse {
  choices?: { message?: { content?: string } }[]
}

function firstChoice(payload: unknown, provider: string): string {
  const content = (payload as OpenAiChatResponse)?.choices?.[0]?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error(`${provider} returned an empty completion`)
  }
  return content
}

export async function withEmptyCompletionRetry<T>(task: () => Promise<T>): Promise<T> {
  try {
    return await task()
  } catch (error) {
    if (!(error instanceof Error) || !EMPTY_COMPLETION_ERROR.test(error.message)) {
      throw error
    }
  }

  return task()
}

function messages(input: string, context: PromptContext): { role: string; content: string }[] {
  return [
    { role: 'system', content: buildSystemPrompt(context) },
    { role: 'user', content: buildUserPrompt(input) }
  ]
}

// --- Sarvam (OpenAI-compatible) ---------------------------------------------

export async function planWithSarvam(
  input: string,
  context: PromptContext,
  config: AppConfig
): Promise<ProviderResponse> {
  if (!config.sarvamApiKey) throw new Error('SARVAM_API_KEY is not set')
  const model = config.llmModel ?? 'sarvam-105b'

  const payload = await postJson(
    'https://api.sarvam.ai/v1/chat/completions',
    { 'api-subscription-key': config.sarvamApiKey },
    {
      model,
      messages: messages(input, context),
      temperature: 0.1,
      response_format: { type: 'json_object' }
    },
    config.llmTimeoutMs
  )

  return { text: firstChoice(payload, 'Sarvam'), model }
}

// --- Ollama (local) ----------------------------------------------------------

export async function planWithOllama(
  input: string,
  context: PromptContext,
  config: AppConfig
): Promise<ProviderResponse> {
  const model = config.llmModel ?? 'qwen2.5:7b'

  const payload = await postJson(
    `${config.ollamaHost.replace(/\/$/, '')}/api/chat`,
    {},
    {
      model,
      messages: messages(input, context),
      stream: false,
      format: 'json',
      options: { temperature: 0.1 }
    },
    config.llmTimeoutMs
  )

  const content = (payload as { message?: { content?: string } })?.message?.content
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Ollama returned an empty completion')
  }
  return { text: content, model }
}

export async function isOllamaReachable(config: AppConfig): Promise<boolean> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 1200)
  try {
    const response = await fetch(`${config.ollamaHost.replace(/\/$/, '')}/api/tags`, {
      signal: controller.signal
    })
    return response.ok
  } catch {
    return false
  } finally {
    clearTimeout(timer)
  }
}

// --- OpenAI (or any OpenAI-compatible endpoint) -----------------------------

export async function planWithOpenai(
  input: string,
  context: PromptContext,
  config: AppConfig
): Promise<ProviderResponse> {
  if (!config.openaiApiKey) throw new Error('OPENAI_API_KEY is not set')
  const model = config.llmModel ?? 'gpt-4o-mini'

  const payload = await postJson(
    `${config.openaiBaseUrl.replace(/\/$/, '')}/chat/completions`,
    { Authorization: `Bearer ${config.openaiApiKey}` },
    {
      model,
      messages: messages(input, context),
      temperature: 0.1,
      response_format: {
        type: 'json_schema',
        json_schema: { name: 'mynah_plan', strict: true, schema: PLAN_SCHEMA }
      }
    },
    config.llmTimeoutMs
  )

  return { text: firstChoice(payload, 'OpenAI'), model }
}

// --- Gemini ------------------------------------------------------------------

export async function planWithGemini(
  input: string,
  context: PromptContext,
  config: AppConfig
): Promise<ProviderResponse> {
  if (!config.geminiApiKey) throw new Error('GEMINI_API_KEY is not set')
  const model = config.llmModel ?? 'gemini-2.0-flash'

  const payload = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    { 'x-goog-api-key': config.geminiApiKey },
    {
      systemInstruction: { parts: [{ text: buildSystemPrompt(context) }] },
      contents: [{ role: 'user', parts: [{ text: buildUserPrompt(input) }] }],
      generationConfig: { temperature: 0.1, responseMimeType: 'application/json' }
    },
    config.llmTimeoutMs
  )

  const text = (payload as { candidates?: { content?: { parts?: { text?: string }[] } }[] })
    ?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '')
    .join('')

  if (!text || !text.trim()) throw new Error('Gemini returned an empty completion')
  return { text, model }
}
