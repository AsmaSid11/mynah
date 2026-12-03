import { app, dialog, ipcMain } from 'electron'
import { HudWindow } from './window'
import { createTray } from './tray'
import { registerHotkey, unregisterHotkeys, HOTKEY } from './hotkey'
import { DaemonBridge } from './daemon-bridge'
import { grantMediaPermissions } from './permissions'
import { loadConfig } from './config'
import { parseCdCommand, resolvePath, settingsStore } from './settings'
import { getSttCapabilities, transcribeAudio } from './stt'
import { getLlmCapabilities, planIntent, refreshOllamaStatus } from './llm'
import { activityLog } from './db/activity-log'
import { getTtsCapabilities, speakText } from './tts'
import {
  IPC,
  type ActivityQuery,
  type DaemonEvent,
  type IntentPlan,
  type MynahSettings,
  type RunCommandRequest,
  type RunMeta,
  type TerminalGeometry,
  type TranscribeResult
} from '../shared/types'

// Voice confirmations play seconds after the last keypress. Without this,
// Chromium's autoplay policy silently blocks Audio.play().
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

const hud = new HudWindow()

interface PendingRun {
  command: string
  cwd: string
  startedAt: number
  meta: RunMeta
  output: string
}

const pendingRuns = new Map<string, PendingRun>()

function notifyActivityChanged(): void {
  hud.browserWindow?.webContents.send(IPC.activityChanged)
}

function finalizeRun(
  id: string,
  result: { exitCode: number | null; status: 'success' | 'failed' | 'error'; message?: string }
): void {
  const pending = pendingRuns.get(id)
  if (!pending) return
  pendingRuns.delete(id)

  const durationMs = Date.now() - pending.startedAt
  activityLog.insert({
    batchId: pending.meta.batchId ?? null,
    kind: pending.meta.input ? 'intent' : 'command',
    input: pending.meta.input ?? null,
    command: pending.command,
    riskLevel: pending.meta.riskLevel ?? null,
    explanation: pending.meta.explanation ?? null,
    cwd: pending.cwd,
    exitCode: result.exitCode,
    durationMs,
    status: result.status,
    provider: pending.meta.provider ?? null,
    model: pending.meta.model ?? null,
    notes: result.message ?? null,
    outputPreview: pending.output.slice(0, 2000) || null
  })
  notifyActivityChanged()
}

function sendToRenderer(event: DaemonEvent): void {
  // Mirror output into the pending buffer so we can store a preview.
  if (event.type === 'output') {
    const pending = pendingRuns.get(event.id)
    if (pending && pending.output.length < 4000) {
      pending.output += event.data
    }
  } else if (event.type === 'exit') {
    finalizeRun(event.id, {
      exitCode: event.exitCode,
      status: event.exitCode === 0 ? 'success' : 'failed'
    })
  } else if (event.type === 'error') {
    finalizeRun(event.id, {
      exitCode: null,
      status: 'error',
      message: event.message
    })
  }

  hud.browserWindow?.webContents.send(IPC.daemonEvent, event)
}

const daemon = new DaemonBridge(sendToRenderer)

function handleDirectoryChange(id: string, command: string, meta: RunMeta): boolean {
  const parsed = parseCdCommand(command)
  if (!parsed) return false

  const cwd = settingsStore.cwd
  pendingRuns.set(id, {
    command,
    cwd,
    startedAt: Date.now(),
    meta,
    output: ''
  })

  try {
    const settings = settingsStore.setCwd(parsed.target)
    sendToRenderer({ type: 'output', id, data: `${settings.cwd}\r\n` })
    sendToRenderer({ type: 'exit', id, exitCode: 0, durationMs: 0 })
  } catch {
    const attempted = resolvePath(parsed.target, cwd)
    sendToRenderer({
      type: 'output',
      id,
      data: `cd: no such directory: ${attempted}\r\n`
    })
    sendToRenderer({ type: 'exit', id, exitCode: 1, durationMs: 0 })
  }
  return true
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => hud.show())

  app.whenReady().then(() => {
    app.setAppUserModelId('dev.mynah.app')
    loadConfig()
    settingsStore.load()
    activityLog.open()
    grantMediaPermissions()

    daemon.start()
    hud.create()
    createTray(hud)

    settingsStore.onChange((settings) => {
      hud.browserWindow?.webContents.send(IPC.settingsChanged, settings)
    })

    if (!registerHotkey(() => hud.toggle())) {
      console.warn(`[mynah] failed to register global hotkey ${HOTKEY} (already in use?)`)
    }

    ipcMain.on(
      IPC.runCommand,
      (_event, id: string, command: string, meta?: RunMeta, pty?: TerminalGeometry) => {
      const runMeta = meta ?? {}
      if (handleDirectoryChange(id, command, runMeta)) return

      pendingRuns.set(id, {
        command,
        cwd: settingsStore.cwd,
        startedAt: Date.now(),
        meta: runMeta,
        output: ''
      })

      const request: RunCommandRequest = {
        type: 'run',
        id,
        command,
        cwd: settingsStore.cwd,
        pty
      }
      daemon.send(request)
      }
    )
    ipcMain.on(IPC.killCommand, (_event, id: string) => {
      daemon.send({ type: 'kill', id })
    })
    ipcMain.on(IPC.writeCommand, (_event, id: string, data: string) => {
      daemon.send({ type: 'write', id, data: String(data ?? '') })
    })
    ipcMain.on(IPC.resizeCommand, (_event, id: string, pty) => {
      daemon.send({ type: 'resize', id, pty })
    })
    ipcMain.on(IPC.hideWindow, () => hud.finalizeHide())
    ipcMain.on(IPC.recording, (_event, recording: boolean) => {
      hud.setRecording(Boolean(recording))
    })

    ipcMain.handle(IPC.sttCapabilities, () => getSttCapabilities())

    ipcMain.handle(IPC.llmCapabilities, async () => {
      await refreshOllamaStatus()
      return getLlmCapabilities()
    })

    ipcMain.handle(IPC.planIntent, async (_event, input: string): Promise<IntentPlan> => {
      const plan = await planIntent(String(input ?? ''))
      // Log the plan itself (even before execution) so refused intents appear in history.
      if (plan.commands.length === 0) {
        activityLog.insert({
          kind: 'intent',
          input: plan.input,
          cwd: settingsStore.cwd,
          status: 'cancelled',
          provider: plan.provider,
          model: plan.model,
          notes: plan.notes ?? 'No commands produced',
          durationMs: plan.latencyMs
        })
        notifyActivityChanged()
      }
      return plan
    })

    ipcMain.handle(IPC.getSettings, (): MynahSettings => settingsStore.get())

    ipcMain.handle(IPC.setWorkingDirectory, (_event, path: string): MynahSettings => {
      return settingsStore.setCwd(String(path ?? ''))
    })

    ipcMain.handle(IPC.pickWorkingDirectory, async (): Promise<MynahSettings | null> => {
      const window = hud.browserWindow
      if (!window) return null

      hud.setRecording(true)
      try {
        const result = await dialog.showOpenDialog(window, {
          title: 'Mynah working directory',
          defaultPath: settingsStore.cwd,
          properties: ['openDirectory', 'createDirectory']
        })
        if (result.canceled || result.filePaths.length === 0) return null
        return settingsStore.setCwd(result.filePaths[0])
      } finally {
        hud.setRecording(false)
        window.focus()
      }
    })

    ipcMain.handle(IPC.ttsCapabilities, () => getTtsCapabilities())

    ipcMain.handle(IPC.setTtsMuted, (_event, muted: boolean): MynahSettings => {
      return settingsStore.setTtsMuted(Boolean(muted))
    })

    ipcMain.handle(IPC.speak, async (_event, text: string) => {
      const settings = settingsStore.get()
      if (settings.ttsMuted) {
        console.log('[mynah] TTS skipped (muted)')
        return null
      }
      try {
        const result = await speakText(String(text ?? ''))
        console.log(
          `[mynah] TTS ${
            result
              ? `played ${result.bytes} bytes in ${result.durationMs}ms`
              : 'skipped (disabled/no key)'
          }: "${String(text).slice(0, 60)}"`
        )
        return result
      } catch (error) {
        console.error('[mynah] TTS error:', error)
        throw error
      }
    })

    ipcMain.handle(IPC.queryActivity, (_event, query?: ActivityQuery) => {
      return activityLog.query(query ?? {})
    })

    ipcMain.handle(IPC.deleteActivity, (_event, id: string) => {
      activityLog.delete(String(id ?? ''))
      notifyActivityChanged()
    })

    ipcMain.handle(IPC.clearActivity, () => {
      activityLog.clear()
      notifyActivityChanged()
    })

    ipcMain.handle(
      IPC.transcribe,
      async (_event, audio: ArrayBuffer | Uint8Array | Buffer): Promise<TranscribeResult> => {
        let bytes: ArrayBuffer
        if (audio instanceof ArrayBuffer) {
          bytes = audio
        } else if (Buffer.isBuffer(audio) || audio instanceof Uint8Array) {
          bytes = audio.buffer.slice(
            audio.byteOffset,
            audio.byteOffset + audio.byteLength
          ) as ArrayBuffer
        } else {
          throw new Error('Empty audio payload')
        }
        if (bytes.byteLength === 0) throw new Error('Empty audio payload')
        return transcribeAudio(bytes)
      }
    )

    hud.show()

    const caps = getSttCapabilities()
    console.log(
      `[mynah] STT engines — sarvam: ${caps.sarvam}, whisper: ${caps.whisper}, preferred: ${caps.preferred ?? 'none'}`
    )
    console.log(`[mynah] working directory: ${settingsStore.cwd}`)
    console.log(
      `[mynah] TTS — ${getTtsCapabilities().available ? 'sarvam bulbul' : 'off'}, muted: ${settingsStore.get().ttsMuted}`
    )

    void refreshOllamaStatus().then(() => {
      const llm = getLlmCapabilities()
      console.log(
        `[mynah] LLM — provider: ${llm.preferred ?? 'none'}, model: ${llm.model ?? 'n/a'}, autorun-safe: ${llm.autoRunSafe}`
      )
    })
  })
}

app.on('window-all-closed', () => {
  // Tray app — keep running.
})

app.on('will-quit', () => {
  unregisterHotkeys()
  daemon.stop()
  activityLog.close()
})
