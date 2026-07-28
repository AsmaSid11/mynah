import { useCallback, useEffect, useState } from 'react'
import type { DaemonEvent } from '../../../shared/types'

export type SessionStatus = 'running' | 'success' | 'failed' | 'error'

export interface CommandSession {
  id: string
  command: string
  /** Raw accumulated PTY output (ANSI intact; stripped at render time). */
  output: string
  status: SessionStatus
  exitCode?: number
  durationMs?: number
}

function applyEvent(session: CommandSession, event: DaemonEvent): CommandSession {
  switch (event.type) {
    case 'output':
      return { ...session, output: session.output + event.data }
    case 'exit':
      return {
        ...session,
        status: event.exitCode === 0 ? 'success' : 'failed',
        exitCode: event.exitCode,
        durationMs: event.durationMs
      }
    case 'error':
      return { ...session, status: 'error', output: session.output + event.message + '\n' }
  }
}

export function useSessions(): {
  sessions: CommandSession[]
  run: (command: string) => void
  kill: (id: string) => void
  clear: () => void
} {
  const [sessions, setSessions] = useState<CommandSession[]>([])

  useEffect(() => {
    return window.mynah.onDaemonEvent((event) => {
      setSessions((prev) =>
        prev.map((session) => (session.id === event.id ? applyEvent(session, event) : session))
      )
    })
  }, [])

  const run = useCallback((command: string) => {
    const trimmed = command.trim()
    if (!trimmed) return
    const id = crypto.randomUUID()
    setSessions((prev) => [...prev, { id, command: trimmed, output: '', status: 'running' }])
    window.mynah.runCommand(id, trimmed)
  }, [])

  const kill = useCallback((id: string) => {
    window.mynah.killCommand(id)
  }, [])

  const clear = useCallback(() => {
    setSessions((prev) => prev.filter((session) => session.status === 'running'))
  }, [])

  return { sessions, run, kill, clear }
}
