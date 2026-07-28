import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { app } from 'electron'
import type { MynahSettings } from '../shared/types'

/**
 * Small JSON-backed settings store in userData. Phase 1-3 only needs the
 * working directory, but this is where keybindings and preferences will live
 * once Phase 4 adds the SQLite-backed activity log.
 */
class SettingsStore {
  private settings: MynahSettings = { cwd: homedir() }
  private listeners = new Set<(settings: MynahSettings) => void>()
  private filePath: string | null = null

  load(): MynahSettings {
    this.filePath = join(app.getPath('userData'), 'settings.json')

    try {
      if (existsSync(this.filePath)) {
        const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<MynahSettings>
        if (typeof parsed.cwd === 'string' && isUsableDirectory(parsed.cwd)) {
          this.settings = { cwd: parsed.cwd }
        }
      }
    } catch (error) {
      console.warn('[mynah] failed to read settings, using defaults:', error)
    }

    return this.settings
  }

  get(): MynahSettings {
    return this.settings
  }

  get cwd(): string {
    return this.settings.cwd
  }

  /**
   * Sets the working directory. `next` may be absolute, `~`-prefixed, or
   * relative to the current directory (as typed in a `cd`).
   */
  setCwd(next: string): MynahSettings {
    const resolved = resolvePath(next, this.settings.cwd)
    if (!isUsableDirectory(resolved)) {
      throw new Error(`Not a directory: ${resolved}`)
    }
    this.settings = { cwd: resolved }
    this.persist()
    for (const listener of this.listeners) listener(this.settings)
    return this.settings
  }

  onChange(listener: (settings: MynahSettings) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private persist(): void {
    if (!this.filePath) return
    try {
      mkdirSync(app.getPath('userData'), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.settings, null, 2), 'utf8')
    } catch (error) {
      console.warn('[mynah] failed to persist settings:', error)
    }
  }
}

function isUsableDirectory(path: string): boolean {
  try {
    return statSync(path).isDirectory()
  } catch {
    return false
  }
}

export function resolvePath(input: string, base: string): string {
  let target = input.trim().replace(/^["']|["']$/g, '')
  if (!target || target === '~') return homedir()
  if (target.startsWith('~/') || target.startsWith('~\\')) {
    target = join(homedir(), target.slice(2))
  }
  return isAbsolute(target) ? resolve(target) : resolve(base, target)
}

/** Matches `cd <path>`, `chdir <path>`, and PowerShell `Set-Location <path>`. */
const CD_PATTERN = /^\s*(?:cd|chdir|sl|set-location)(?:\s+(?:-Path\s+)?(.+?))?\s*$/i

/** Returns the requested target when a command is a bare directory change. */
export function parseCdCommand(command: string): { target: string } | null {
  // Only intercept a standalone cd — anything chained still goes to the PTY.
  if (/[|;&]|&&/.test(command)) return null
  const match = command.match(CD_PATTERN)
  if (!match) return null
  return { target: match[1]?.trim() || '~' }
}

export const settingsStore = new SettingsStore()
