import { join } from 'node:path'
import { utilityProcess, type UtilityProcess } from 'electron'
import type { DaemonEvent, DaemonRequest } from '../shared/types'

/**
 * Owns the PTY execution daemon (an Electron utilityProcess) and routes
 * typed messages between it and the rest of the app. The daemon is fully
 * decoupled behind this message protocol so it can later be replaced by a
 * standalone external daemon without touching the renderer.
 */
export class DaemonBridge {
  private child: UtilityProcess | null = null
  private stopped = false

  constructor(private readonly onEvent: (event: DaemonEvent) => void) {}

  start(): void {
    this.stopped = false
    this.spawn()
  }

  send(request: DaemonRequest): void {
    this.child?.postMessage(request)
  }

  stop(): void {
    this.stopped = true
    this.child?.kill()
    this.child = null
  }

  private spawn(): void {
    this.child = utilityProcess.fork(join(__dirname, 'daemon.js'), [], {
      serviceName: 'mynah-pty-daemon',
      stdio: 'inherit'
    })

    this.child.on('message', (event: DaemonEvent) => this.onEvent(event))

    // Respawn on crash so a wedged PTY can't take the whole app down.
    this.child.on('exit', (code) => {
      if (!this.stopped) {
        console.warn(`[mynah] daemon exited with code ${code}, respawning`)
        setTimeout(() => this.spawn(), 500)
      }
    })
  }
}
