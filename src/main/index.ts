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
import {
  IPC,
  type DaemonEvent,
  type IntentPlan,
  type MynahSettings,
  type RunCommandRequest,
  type TranscribeResult
} from '../shared/types'

const hud = new HudWindow()

function sendToRenderer(event: DaemonEvent): void {
  hud.browserWindow?.webContents.send(IPC.daemonEvent, event)
}

const daemon = new DaemonBridge(sendToRenderer)

/**
 * Each command runs in its own short-lived PTY, so a plain `cd` would be
 * forgotten immediately. Intercept it and move the persistent working
 * directory instead, replying with synthetic daemon events so the HUD shows
 * the result like any other command.
 */
function handleDirectoryChange(id: string, command: string): boolean {
  const parsed = parseCdCommand(command)
  if (!parsed) return false

  try {
    const settings = settingsStore.setCwd(parsed.target)
    sendToRenderer({ type: 'output', id, data: `${settings.cwd}\r\n` })
    sendToRenderer({ type: 'exit', id, exitCode: 0, durationMs: 0 })
  } catch {
    const attempted = resolvePath(parsed.target, settingsStore.cwd)
    sendToRenderer({
      type: 'output',
      id,
      data: `cd: no such directory: ${attempted}\r\n`
    })
    sendToRenderer({ type: 'exit', id, exitCode: 1, durationMs: 0 })
  }
  return true
}

// Mynah is a single-instance tray app: a second launch just summons the HUD.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => hud.show())

  app.whenReady().then(() => {
    app.setAppUserModelId('dev.mynah.app')
    loadConfig()
    settingsStore.load()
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

    // IPC wiring: renderer -> daemon
    ipcMain.on(IPC.runCommand, (_event, id: string, command: string) => {
      if (handleDirectoryChange(id, command)) return
      const request: RunCommandRequest = { type: 'run', id, command, cwd: settingsStore.cwd }
      daemon.send(request)
    })
    ipcMain.on(IPC.killCommand, (_event, id: string) => {
      daemon.send({ type: 'kill', id })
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
      return planIntent(String(input ?? ''))
    })

    ipcMain.handle(IPC.getSettings, (): MynahSettings => settingsStore.get())

    ipcMain.handle(IPC.setWorkingDirectory, (_event, path: string): MynahSettings => {
      return settingsStore.setCwd(String(path ?? ''))
    })

    ipcMain.handle(IPC.pickWorkingDirectory, async (): Promise<MynahSettings | null> => {
      const window = hud.browserWindow
      if (!window) return null

      // The picker steals focus; don't let blur dismiss the HUD behind it.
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

    ipcMain.handle(IPC.transcribe, async (_event, audio: ArrayBuffer | Uint8Array | Buffer): Promise<TranscribeResult> => {
      let bytes: ArrayBuffer
      if (audio instanceof ArrayBuffer) {
        bytes = audio
      } else if (Buffer.isBuffer(audio) || audio instanceof Uint8Array) {
        bytes = audio.buffer.slice(audio.byteOffset, audio.byteOffset + audio.byteLength) as ArrayBuffer
      } else {
        throw new Error('Empty audio payload')
      }
      if (bytes.byteLength === 0) throw new Error('Empty audio payload')
      return transcribeAudio(bytes)
    })

    // Show the HUD on first launch so the user sees it exists.
    hud.show()

    const caps = getSttCapabilities()
    console.log(
      `[mynah] STT engines — sarvam: ${caps.sarvam}, whisper: ${caps.whisper}, preferred: ${caps.preferred ?? 'none'}`
    )
    console.log(`[mynah] working directory: ${settingsStore.cwd}`)

    void refreshOllamaStatus().then(() => {
      const llm = getLlmCapabilities()
      console.log(
        `[mynah] LLM — provider: ${llm.preferred ?? 'none'}, model: ${llm.model ?? 'n/a'}, autorun-safe: ${llm.autoRunSafe}`
      )
    })
  })
}

// Tray app: keep running when the window is hidden/closed.
app.on('window-all-closed', () => {
  // Intentionally empty — quitting happens via the tray menu.
})

app.on('will-quit', () => {
  unregisterHotkeys()
  daemon.stop()
})
