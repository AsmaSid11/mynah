/**
 * Downloads the whisper.cpp CLI (Windows x64) and the multilingual ggml-base
 * model into resources/whisper/. Run once before using offline voice input:
 *
 *     npm run setup:whisper
 *
 * Idempotent — skips anything already downloaded.
 */
const { createWriteStream, existsSync, mkdirSync, rmSync } = require('node:fs')
const { readdir } = require('node:fs/promises')
const { join } = require('node:path')
const { tmpdir } = require('node:os')
const { execFileSync } = require('node:child_process')
const { Readable } = require('node:stream')
const { pipeline } = require('node:stream/promises')

const WHISPER_ZIP_URL =
  'https://github.com/ggml-org/whisper.cpp/releases/download/v1.9.1/whisper-bin-x64.zip'
const MODEL_URL = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin'

const ROOT = join(__dirname, '..')
const BIN_DIR = join(ROOT, 'resources', 'whisper', 'bin')
const MODEL_DIR = join(ROOT, 'resources', 'whisper', 'models')
const MODEL_PATH = join(MODEL_DIR, 'ggml-base.bin')

async function findFile(dir, name) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true })
  const hit = entries.find((e) => e.isFile() && e.name.toLowerCase() === name)
  return hit ? join(hit.parentPath ?? hit.path, hit.name) : null
}

async function download(url, destination, label) {
  console.log(`> Downloading ${label} ...`)
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok || !response.body) {
    throw new Error(`${label}: HTTP ${response.status} ${response.statusText}`)
  }
  await pipeline(Readable.fromWeb(response.body), createWriteStream(destination))
  console.log(`> Saved ${label} -> ${destination}`)
}

async function main() {
  if (process.platform !== 'win32') {
    console.error(
      'This setup script targets Windows x64. On other platforms install whisper.cpp yourself and set MYNAH_WHISPER_DIR.'
    )
    process.exit(1)
  }

  mkdirSync(BIN_DIR, { recursive: true })
  mkdirSync(MODEL_DIR, { recursive: true })

  if (await findFile(BIN_DIR, 'whisper-cli.exe')) {
    console.log('> whisper-cli.exe already present, skipping binary download')
  } else {
    const zipPath = join(tmpdir(), 'mynah-whisper-bin-x64.zip')
    await download(WHISPER_ZIP_URL, zipPath, 'whisper.cpp v1.9.1 (win x64)')
    console.log('> Extracting ...')
    execFileSync('powershell.exe', [
      '-NoProfile',
      '-Command',
      `Expand-Archive -LiteralPath '${zipPath}' -DestinationPath '${BIN_DIR}' -Force`
    ])
    rmSync(zipPath, { force: true })
    const cli = await findFile(BIN_DIR, 'whisper-cli.exe')
    if (!cli) throw new Error('whisper-cli.exe not found after extraction')
    console.log(`> whisper-cli ready: ${cli}`)
  }

  if (existsSync(MODEL_PATH)) {
    console.log('> ggml-base.bin already present, skipping model download')
  } else {
    await download(MODEL_URL, MODEL_PATH, 'ggml-base multilingual model (~142 MB)')
  }

  console.log('> Whisper setup complete.')
}

main().catch((error) => {
  console.error(`Setup failed: ${error.message}`)
  process.exit(1)
})
