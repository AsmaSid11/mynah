import { app, ipcMain } from 'electron'
import { HudWindow } from './window'
import { createTray } from './tray'
import { registerHotkey, unregisterHotkeys, HOTKEY } from './hotkey'
import { DaemonBridge } from './daemon-bridge'
import { IPC, type RunCommandRequest } from '../shared/types'

const hud = new HudWindow()

const daemon = new DaemonBridge((event) => {
  hud.browserWindow?.webContents.send(IPC.daemonEvent, event)
})

// Mynah is a single-instance tray app: a second launch just summons the HUD.
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => hud.show())

  app.whenReady().then(() => {
    app.setAppUserModelId('dev.mynah.app')

    daemon.start()
    hud.create()
    createTray(hud)

    if (!registerHotkey(() => hud.toggle())) {
      console.warn(`[mynah] failed to register global hotkey ${HOTKEY} (already in use?)`)
    }

    // IPC wiring: renderer -> daemon
    ipcMain.on(IPC.runCommand, (_event, id: string, command: string) => {
      const request: RunCommandRequest = { type: 'run', id, command }
      daemon.send(request)
    })
    ipcMain.on(IPC.killCommand, (_event, id: string) => {
      daemon.send({ type: 'kill', id })
    })
    ipcMain.on(IPC.hideWindow, () => hud.finalizeHide())

    // Show the HUD on first launch so the user sees it exists.
    hud.show()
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
