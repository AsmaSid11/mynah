import { useCallback, useEffect, useRef, useState } from 'react'
import type { IntentPlan, LlmCapabilities } from '../../../shared/types'
import { friendlyLlmError } from '../../../shared/command-detect'

export type IntentStatus = 'idle' | 'planning' | 'preview' | 'error'

export interface IntentState {
  status: IntentStatus
  plan: IntentPlan | null
  error: string | null
  /** Elapsed ms while status === 'planning' (for the HUD timer). */
  planningMs: number
  capabilities: LlmCapabilities | null
  interpret: (input: string) => void
  approve: () => void
  cancel: () => void
}

interface UseIntentOptions {
  onExecute: (commands: string[], plan: IntentPlan) => void
}

export function useIntent({ onExecute }: UseIntentOptions): IntentState {
  const [status, setStatus] = useState<IntentStatus>('idle')
  const [plan, setPlan] = useState<IntentPlan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [planningMs, setPlanningMs] = useState(0)
  const [capabilities, setCapabilities] = useState<LlmCapabilities | null>(null)

  const planRef = useRef<IntentPlan | null>(null)
  planRef.current = plan
  const onExecuteRef = useRef(onExecute)
  onExecuteRef.current = onExecute

  useEffect(() => {
    void window.mynah.getLlmCapabilities().then(setCapabilities)
  }, [])

  useEffect(() => {
    if (status !== 'planning') {
      setPlanningMs(0)
      return
    }
    const startedAt = Date.now()
    const tick = setInterval(() => setPlanningMs(Date.now() - startedAt), 100)
    return () => clearInterval(tick)
  }, [status])

  const interpret = useCallback((input: string) => {
    const trimmed = input.trim()
    if (!trimmed) return

    setStatus('planning')
    setError(null)
    setPlan(null)

    void (async () => {
      try {
        const result = await window.mynah.planIntent(trimmed)
        setPlan(result)
        if (result.commands.length === 0) {
          setError(result.notes ?? 'Could not map that to a command')
          setStatus('error')
          return
        }
        setStatus('preview')
      } catch (err) {
        const raw = err instanceof Error ? err.message : String(err)
        setError(friendlyLlmError(raw))
        setStatus('error')
      }
    })()
  }, [])

  const approve = useCallback(() => {
    const staged = planRef.current
    if (!staged || staged.commands.length === 0) return
    onExecuteRef.current(
      staged.commands.map((command) => command.command),
      staged
    )
    setPlan(null)
    setStatus('idle')
  }, [])

  const cancel = useCallback(() => {
    setPlan(null)
    setError(null)
    setStatus('idle')
  }, [])

  return { status, plan, error, planningMs, capabilities, interpret, approve, cancel }
}
