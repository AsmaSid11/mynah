import { app, Menu, Tray } from 'electron'
import { createTrayIcon } from './tray-icon'
import type { HudWindow } from './window'

let tray: Tray | null = null

export function createTray(hud: HudWindow): Tray {
  tray = new Tray(createTrayIcon())
  tray.setToolTip('Mynah — voice terminal co-pilot (Alt+Space)')

  const menu = Menu.buildFromTemplate([
    { label: 'Show / Hide HUD', accelerator: 'Alt+Space', click: () => hud.toggle() },
    { type: 'separator' },
    { label: 'Quit Mynah', click: () => app.quit() }
  ])
  tray.setContextMenu(menu)
  tray.on('click', () => hud.toggle())

  return tray
}
