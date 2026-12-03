import { existsSync, mkdirSync, readFileSync, writeFileSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join, resolve } from 'node:path'
import { app } from 'electron'
import type { MynahSettings, WindowBounds } from '../shared/types'

const DEFAULTS: MynahSettings = {
  cwd: '',
  ttsMuted: false,
  ttsEnabled: true
}

/**
 * JSON-backed settings store in userData. Working directory + TTS preferences;
 * the SQLite activity log holds command history separately.
 */
class SettingsStore {
  private settings: MynahSettings = { ...DEFAULTS, cwd: homedir() }
  private listeners = new Set<(settings: MynahSettings) => void>()
  private filePath: string | null = null

  load(): MynahSettings {
    this.filePath = join(app.getPath('userData'), 'settings.json')
    const fallbackCwd = defaultWorkingDirectory()

    try {
      if (existsSync(this.filePath)) {
        const parsed = JSON.parse(readFileSync(this.filePath, 'utf8')) as Partial<MynahSettings>
        const cwd =
          typeof parsed.cwd === 'string' && isUsableDirectory(parsed.cwd)
            ? parsed.cwd
            : fallbackCwd
        this.settings = {
          cwd,
          ttsMuted: Boolean(parsed.ttsMuted),
          ttsEnabled: parsed.ttsEnabled !== false,
          windowBounds: sanitizeWindowBounds(parsed.windowBounds)
        }
      } else {
        this.settings = { ...DEFAULTS, cwd: fallbackCwd }
        this.persist()
      }
    } catch (error) {
      console.warn('[mynah] failed to read settings, using defaults:', error)
      this.settings = { ...DEFAULTS, cwd: fallbackCwd }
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
    return this.patch({ cwd: resolved })
  }

  setTtsMuted(muted: boolean): MynahSettings {
    return this.patch({ ttsMuted: muted })
  }

  setTtsEnabled(enabled: boolean): MynahSettings {
    return this.patch({ ttsEnabled: enabled })
  }

  setWindowBounds(bounds: WindowBounds): MynahSettings {
    const windowBounds = sanitizeWindowBounds(bounds)
    return windowBounds ? this.patch({ windowBounds }) : this.settings
  }

  onChange(listener: (settings: MynahSettings) => void): () => void {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }

  private patch(partial: Partial<MynahSettings>): MynahSettings {
    this.settings = { ...this.settings, ...partial }
    this.persist()
    for (const listener of this.listeners) listener(this.settings)
    return this.settings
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

/** Prefer the project folder in dev; fall back to the user's home. */
function defaultWorkingDirectory(): string {
  const candidates = [process.cwd()]
  for (const candidate of candidates) {
    if (isUsableDirectory(candidate)) return candidate
  }
  return homedir()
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

function sanitizeWindowBounds(bounds: unknown): WindowBounds | undefined {
  if (!bounds || typeof bounds !== 'object') return undefined
  const candidate = bounds as Partial<WindowBounds>
  const width = Number(candidate.width)
  const height = Number(candidate.height)
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 640 || height < 420) {
    return undefined
  }

  const sanitized: WindowBounds = {
    width: Math.round(width),
    height: Math.round(height)
  }

  if (Number.isFinite(candidate.x)) sanitized.x = Math.round(candidate.x!)
  if (Number.isFinite(candidate.y)) sanitized.y = Math.round(candidate.y!)

  return sanitized
}
