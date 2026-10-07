/**
 * Test-only entry point. Bundled separately so smoke scripts can exercise
 * internals without booting the whole HUD app.
 */
export { classifyRisk, escalateRisk } from '../shared/safety'
export { detectInputMode, friendlyLlmError } from '../shared/command-detect'
export { getLlmCapabilities, planIntent, refreshOllamaStatus } from './llm'
export { loadConfig } from './config'
export { getSttCapabilities } from './stt'
export { buildSpokenSummary, getTtsCapabilities } from './tts'
export { activityLog } from './db/activity-log'
