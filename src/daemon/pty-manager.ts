import { homedir } from 'node:os'
import * as pty from 'node-pty'
import type { DaemonEvent } from '../shared/types'

interface PtySession {
  proc: pty.IPty
  startedAt: number
}

/**
 * Runs each command in its own short-lived PTY so sessions are isolated and
 * exit codes are unambiguous. Output is streamed chunk-by-chunk via the
 * injected emitter.
 */
export class PtyManager {
  private readonly sessions = new Map<string, PtySession>()

  constructor(private readonly emit: (event: DaemonEvent) => void) {}

  run(id: string, command: string, cwd?: string): void {
    const isWindows = process.platform === 'win32'
    const shell = isWindows ? 'powershell.exe' : (process.env.SHELL ?? 'bash')
    const args = isWindows
      ? ['-NoLogo', '-NoProfile', '-Command', command]
      : ['-lc', command]

    const startedAt = Date.now()
    let proc: pty.IPty
    try {
      proc = pty.spawn(shell, args, {
        name: 'xterm-256color',
        cols: 100,
        rows: 40,
        cwd: cwd ?? homedir(),
        env: process.env as Record<string, string>
      })
    } catch (error) {
      this.emit({
        type: 'error',
        id,
        message: error instanceof Error ? error.message : String(error)
      })
      return
    }

    this.sessions.set(id, { proc, startedAt })

    proc.onData((data) => this.emit({ type: 'output', id, data }))

    proc.onExit(({ exitCode }) => {
      this.sessions.delete(id)
      this.emit({ type: 'exit', id, exitCode, durationMs: Date.now() - startedAt })
    })
  }

  kill(id: string): void {
    const session = this.sessions.get(id)
    if (!session) return
    try {
      session.proc.kill()
    } catch {
      // Process already dead; onExit cleanup handles the rest.
    }
  }

  disposeAll(): void {
    for (const id of this.sessions.keys()) {
      this.kill(id)
    }
  }
}
