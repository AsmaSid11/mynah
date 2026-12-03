import { useCallback, useEffect, useRef, useState } from 'react'
import type { DaemonEvent, IntentPlan, RunMeta, TerminalGeometry } from '../../../shared/types'

export type SessionStatus = 'running' | 'success' | 'failed' | 'error'

export interface CommandSession {
  id: string
  command: string
  output: string
  status: SessionStatus
  exitCode?: number
  durationMs?: number
  abortedSequence?: boolean
}

export interface SequenceResult {
  batchId: string
  input?: string
  commands: string[]
  exitCodes: number[]
  success: boolean
  aborted: boolean
  plan?: IntentPlan | null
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
  run: (command: string, meta?: RunMeta) => void
  runSequence: (commands: string[], meta?: Omit<RunMeta, 'riskLevel' | 'explanation'> & { plan?: IntentPlan }) => void
  kill: (id: string) => void
  write: (id: string, data: string) => void
  interrupt: (id: string) => void
  clear: () => void
  setTerminalGeometry: (geometry: TerminalGeometry) => void
}

interface UseSessionsOptions {
  onSequenceComplete?: (result: SequenceResult) => void
}

export function useSessions(options: UseSessionsOptions = {}): SessionsApi {
  const [sessions, setSessions] = useState<CommandSession[]>([])
  const sessionsRef = useRef<CommandSession[]>([])
  sessionsRef.current = sessions
  const terminalGeometryRef = useRef<TerminalGeometry>({ cols: 80, rows: 24 })
  const queueRef = useRef<{
    pending: string[]
    activeId: string | null
    batchId: string
    input?: string
    commands: string[]
    exitCodes: number[]
    plan?: IntentPlan | null
    metas: RunMeta[]
  } | null>(null)

  const onCompleteRef = useRef(options.onSequenceComplete)
  onCompleteRef.current = options.onSequenceComplete

  const startCommand = useCallback((command: string, meta?: RunMeta): string => {
    const id = crypto.randomUUID()
    setSessions((prev) => [...prev, { id, command, output: '', status: 'running' }])
    window.mynah.runCommand(id, command, meta, terminalGeometryRef.current)
    return id
  }, [])

  const finishSequence = useCallback((success: boolean, aborted: boolean) => {
    const queue = queueRef.current
    if (!queue) return
    onCompleteRef.current?.({
      batchId: queue.batchId,
      input: queue.input,
      commands: queue.commands,
      exitCodes: [...queue.exitCodes],
      success,
      aborted,
      plan: queue.plan
    })
    queueRef.current = null
  }, [])

  useEffect(() => {
    return window.mynah.onDaemonEvent((event) => {
      setSessions((prev) =>
        prev.map((session) => (session.id === event.id ? applyEvent(session, event) : session))
      )

      const queue = queueRef.current
      if (!queue || event.id !== queue.activeId) return

      if (event.type === 'exit') {
        queue.exitCodes.push(event.exitCode)
        if (event.exitCode === 0) {
          const stepIndex = queue.exitCodes.length
          const next = queue.pending.shift()
          if (next) {
            queue.activeId = startCommand(next, {
              ...queue.metas[stepIndex],
              batchId: queue.batchId,
              input: queue.input
            })
          } else {
            finishSequence(true, false)
          }
        } else {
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
          finishSequence(false, abandoned > 0)
        }
      } else if (event.type === 'error') {
        queue.pending = []
        queue.activeId = null
        finishSequence(false, true)
      }
    })
  }, [startCommand, finishSequence])

  const run = useCallback(
    (command: string, meta?: RunMeta) => {
      const trimmed = command.trim()
      if (!trimmed) return
      const batchId = meta?.batchId ?? crypto.randomUUID()
      queueRef.current = {
        pending: [],
        activeId: null,
        batchId,
        input: meta?.input,
        commands: [trimmed],
        exitCodes: [],
        metas: [meta ?? {}],
        plan: null
      }
      queueRef.current.activeId = startCommand(trimmed, { ...meta, batchId })
    },
    [startCommand]
  )

  const runSequence = useCallback(
    (
      commands: string[],
      meta?: Omit<RunMeta, 'riskLevel' | 'explanation'> & { plan?: IntentPlan }
    ) => {
      const cleaned = commands.map((command) => command.trim()).filter(Boolean)
      if (cleaned.length === 0) return
      const batchId = meta?.batchId ?? crypto.randomUUID()
      const plan = meta?.plan ?? null
      const metas: RunMeta[] = cleaned.map((_command, index) => ({
        batchId,
        input: meta?.input ?? plan?.input,
        provider: meta?.provider ?? plan?.provider,
        model: meta?.model ?? plan?.model,
        riskLevel: plan?.commands[index]?.riskLevel,
        explanation: plan?.commands[index]?.explanation ?? plan?.commands[index]?.reason ?? undefined
      }))
      const [first, ...rest] = cleaned
      queueRef.current = {
        pending: rest,
        activeId: null,
        batchId,
        input: meta?.input ?? plan?.input,
        commands: cleaned,
        exitCodes: [],
        metas,
        plan
      }
      queueRef.current.activeId = startCommand(first, metas[0])
    },
    [startCommand]
  )

  const kill = useCallback((id: string) => {
    if (queueRef.current?.activeId === id) {
      queueRef.current.pending = []
    }
    window.mynah.killCommand(id)
  }, [])

  const clear = useCallback(() => {
    setSessions((prev) => prev.filter((session) => session.status === 'running'))
  }, [])

  const write = useCallback((id: string, data: string) => {
    if (!data) return
    window.mynah.writeCommand(id, data)
  }, [])

  const interrupt = useCallback((id: string) => {
    window.mynah.writeCommand(id, '\u0003')
  }, [])

  const setTerminalGeometry = useCallback((geometry: TerminalGeometry) => {
    terminalGeometryRef.current = geometry
    for (const session of sessionsRef.current) {
      if (session.status === 'running') {
        window.mynah.resizeCommand(session.id, geometry)
      }
    }
  }, [])

  return { sessions, run, runSequence, kill, write, interrupt, clear, setTerminalGeometry }
}
