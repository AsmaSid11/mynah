/* eslint-disable no-control-regex */
const OSC_SEQUENCE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g
const CSI_SEQUENCE = /\x1b\[[0-9;?]*[ -/]*[@-~]/g
const SINGLE_CHAR_ESCAPE = /\x1b[@-Z\\-_]/g

/**
 * Strips ANSI escape sequences and normalizes line endings so raw ConPTY
 * output renders as plain text. (A real terminal emulator arrives in a later
 * phase; Phase 1 favors readable scrollback.)
 */
export function toPlainText(raw: string): string {
  return raw
    .replace(OSC_SEQUENCE, '')
    .replace(CSI_SEQUENCE, '')
    .replace(SINGLE_CHAR_ESCAPE, '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/\x07/g, '')
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
}
