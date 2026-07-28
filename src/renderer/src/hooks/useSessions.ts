import { useCallback, useEffect, useRef, useState } from 'react'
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
  /** Set when a queued sequence was abandoned because this step failed. */
  abortedSequence?: boolean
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

export interface SessionsApi {
  sessions: CommandSession[]
  run: (command: string) => void
  /** Runs commands in order, stopping at the first non-zero exit. */
  runSequence: (commands: string[]) => void
  kill: (id: string) => void
  clear: () => void
}

export function useSessions(): SessionsApi {
  const [sessions, setSessions] = useState<CommandSession[]>([])
  /** Remaining commands of the active sequence, plus the id we're waiting on. */
  const queueRef = useRef<{ pending: string[]; activeId: string | null }>({
    pending: [],
    activeId: null
  })

  const startCommand = useCallback((command: string): string => {
    const id = crypto.randomUUID()
    setSessions((prev) => [...prev, { id, command, output: '', status: 'running' }])
    window.mynah.runCommand(id, command)
    return id
  }, [])

  useEffect(() => {
    return window.mynah.onDaemonEvent((event) => {
      setSessions((prev) =>
        prev.map((session) => (session.id === event.id ? applyEvent(session, event) : session))
      )

      const queue = queueRef.current
      if (event.id !== queue.activeId) return

      if (event.type === 'exit') {
        if (event.exitCode === 0) {
          const next = queue.pending.shift()
          queue.activeId = next ? startCommand(next) : null
        } else {
          // Abort the rest of the plan so a failed step can't cascade.
          const abandoned = queue.pending.length
          queue.pending = []
          queue.activeId = null
          if (abandoned > 0) {
            setSessions((prev) =>
              prev.map((session) =>
                session.id === event.id ? { ...session, abortedSequence: true } : session
              )
            )
          }
        }
      } else if (event.type === 'error') {
        queue.pending = []
        queue.activeId = null
      }
    })
  }, [startCommand])

  const run = useCallback(
    (command: string) => {
      const trimmed = command.trim()
      if (!trimmed) return
      startCommand(trimmed)
    },
    [startCommand]
  )

  const runSequence = useCallback(
    (commands: string[]) => {
      const cleaned = commands.map((command) => command.trim()).filter(Boolean)
      if (cleaned.length === 0) return
      const [first, ...rest] = cleaned
      queueRef.current = { pending: rest, activeId: null }
      queueRef.current.activeId = startCommand(first)
    },
    [startCommand]
  )

  const kill = useCallback((id: string) => {
    // Killing a step also cancels whatever was queued behind it.
    if (queueRef.current.activeId === id) {
      queueRef.current.pending = []
    }
    window.mynah.killCommand(id)
  }, [])

  const clear = useCallback(() => {
    setSessions((prev) => prev.filter((session) => session.status === 'running'))
  }, [])

  return { sessions, run, runSequence, kill, clear }
}
