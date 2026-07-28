import { existsSync, readdirSync } from 'node:fs'
import { writeFile, unlink, readFile } from 'node:fs/promises'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import type { AppConfig } from '../config'
import type { SttEngine, TranscribeResult } from '../../shared/types'

const execFileAsync = promisify(execFile)

export interface WhisperPaths {
  cli: string
  model: string
}

function findFileRecursive(dir: string, name: string): string | null {
  if (!existsSync(dir)) return null
  const entries = readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = join(dir, entry.name)
    if (entry.isFile() && entry.name.toLowerCase() === name.toLowerCase()) {
      return full
    }
    if (entry.isDirectory()) {
      const hit = findFileRecursive(full, name)
      if (hit) return hit
    }
  }
  return null
}

export function resolveWhisperPaths(config: AppConfig): WhisperPaths | null {
  const root = config.whisperDir
  const cliName = process.platform === 'win32' ? 'whisper-cli.exe' : 'whisper-cli'
  const cli =
    findFileRecursive(join(root, 'bin'), cliName) ?? findFileRecursive(root, cliName)
  const model =
    findFileRecursive(join(root, 'models'), 'ggml-base.bin') ??
    findFileRecursive(root, 'ggml-base.bin')

  if (!cli || !model) return null
  return { cli, model }
}

export function isWhisperAvailable(config: AppConfig): boolean {
  return resolveWhisperPaths(config) !== null
}

/**
 * Runs whisper.cpp CLI on a WAV buffer. Uses -nt (no timestamps) and -np
 * (quiet) so stdout is essentially the transcript.
 */
export async function transcribeWithWhisper(
  audio: ArrayBuffer,
  config: AppConfig
): Promise<TranscribeResult> {
  const paths = resolveWhisperPaths(config)
  if (!paths) {
    throw new Error(
      'Whisper.cpp not found. Run `npm run setup:whisper` (or set MYNAH_WHISPER_DIR).'
    )
  }

  const startedAt = Date.now()
  const id = randomUUID()
  const wavPath = join(tmpdir(), `mynah-whisper-${id}.wav`)
  const outBase = join(tmpdir(), `mynah-whisper-${id}`)

  try {
    await writeFile(wavPath, Buffer.from(audio))

    // -otxt writes <outBase>.txt; -nt strips timestamps; -np reduces noise.
    await execFileAsync(
      paths.cli,
      ['-m', paths.model, '-f', wavPath, '-otxt', '-of', outBase, '-nt', '-np'],
      {
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
        cwd: dirname(paths.cli)
      }
    )

    const txtPath = `${outBase}.txt`
    let transcript = ''
    if (existsSync(txtPath)) {
      transcript = (await readFile(txtPath, 'utf8')).trim()
      await unlink(txtPath).catch(() => undefined)
    }

    if (!transcript) {
      throw new Error('Whisper produced an empty transcript')
    }

    return {
      transcript,
      engine: 'whisper' satisfies SttEngine,
      languageCode: null,
      durationMs: Date.now() - startedAt
    }
  } finally {
    await unlink(wavPath).catch(() => undefined)
  }
}
