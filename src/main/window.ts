import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import { IPC } from '../shared/types'
import { settingsStore } from './settings'

const HUD_WIDTH = 760
const HUD_HEIGHT = 520
const HUD_MIN_WIDTH = 680
const HUD_MIN_HEIGHT = 460
/** Fallback so a stuck renderer can never leave the window un-hideable. */
const HIDE_ANIMATION_TIMEOUT_MS = 450

/**
 * Owns the floating HUD window and the show/hide choreography.
 *
 * Hiding is a two-step handshake so the renderer can play its exit
 * animation first: main sends a visibility=false intent, the renderer
 * animates out, then calls back over IPC.hideWindow and the window
 * actually hides (with a timeout fallback).
 */
export class HudWindow {
  private win: BrowserWindow | null = null
  private hideTimer: NodeJS.Timeout | null = null
  /** When true, blur must not auto-hide (voice capture is active). */
  private recording = false

  create(): BrowserWindow {
    const { workArea } = screen.getPrimaryDisplay()
    const savedBounds = settingsStore.get().windowBounds
    const width = savedBounds?.width ?? HUD_WIDTH
    const height = savedBounds?.height ?? HUD_HEIGHT
    const x = savedBounds?.x ?? Math.round(workArea.x + (workArea.width - width) / 2)
    const y = savedBounds?.y ?? Math.round(workArea.y + workArea.height * 0.12)

    this.win = new BrowserWindow({
      width,
      height,
      x,
      y,
      show: false,
      frame: false,
      resizable: true,
      minWidth: HUD_MIN_WIDTH,
      minHeight: HUD_MIN_HEIGHT,
      maximizable: false,
      fullscreenable: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      // Real backdrop blur on Windows 11; silently ignored elsewhere.
      backgroundMaterial: 'acrylic',
      vibrancy: 'under-window',
      backgroundColor: '#00000000',
      webPreferences: {
        preload: join(__dirname, '../preload/index.js'),
        sandbox: false
      }
    })

    this.win.setAlwaysOnTop(true, 'pop-up-menu')
    this.win.on('moved', () => this.persistBounds())
    this.win.on('resized', () => this.persistBounds())

    // Auto-hide when the HUD loses focus, launcher-style. Skipped while
    // recording (OS mic prompt / focus loss) or when DevTools are focused.
    this.win.on('blur', () => {
      if (
        this.win &&
        !this.recording &&
        !this.win.webContents.isDevToolsFocused() &&
        this.win.isVisible()
      ) {
        this.requestHide()
      }
    })

    if (process.env['ELECTRON_RENDERER_URL']) {
      void this.win.loadURL(process.env['ELECTRON_RENDERER_URL'])
    } else {
      void this.win.loadFile(join(__dirname, '../renderer/index.html'))
    }

    this.win.on('closed', () => {
      this.win = null
    })

    return this.win
  }

  get browserWindow(): BrowserWindow | null {
    return this.win
  }

  show(): void {
    if (!this.win) return
    this.cancelHideTimer()
    this.win.show()
    this.win.focus()
    this.win.webContents.send(IPC.visibility, true)
  }

  /** Ask the renderer to animate out; actually hides via finalizeHide(). */
  requestHide(): void {
    if (!this.win || !this.win.isVisible() || this.hideTimer) return
    this.win.webContents.send(IPC.visibility, false)
    this.hideTimer = setTimeout(() => this.finalizeHide(), HIDE_ANIMATION_TIMEOUT_MS)
  }

  /** Called when the renderer's exit animation completes (or on timeout). */
  finalizeHide(): void {
    this.cancelHideTimer()
    this.win?.hide()
  }

  toggle(): void {
    if (!this.win) return
    if (this.win.isVisible() && this.win.isFocused()) {
      this.requestHide()
    } else {
      this.show()
    }
  }

  setRecording(recording: boolean): void {
    this.recording = recording
  }

  private cancelHideTimer(): void {
    if (this.hideTimer) {
      clearTimeout(this.hideTimer)
      this.hideTimer = null
    }
  }

  private persistBounds(): void {
    if (!this.win) return
    const bounds = this.win.getBounds()
    settingsStore.setWindowBounds(bounds)
  }
}
