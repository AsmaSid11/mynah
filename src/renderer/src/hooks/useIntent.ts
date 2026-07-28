import { useCallback, useEffect, useRef, useState } from 'react'
import type { IntentPlan, LlmCapabilities } from '../../../shared/types'

export type IntentStatus = 'idle' | 'planning' | 'preview' | 'error'

export interface IntentState {
  status: IntentStatus
  plan: IntentPlan | null
  error: string | null
  capabilities: LlmCapabilities | null
  /** Interpret natural language and stage a plan for review. */
  interpret: (input: string) => void
  /** Execute the staged plan. */
  approve: () => void
  /** Discard the staged plan (or clear an error). */
  cancel: () => void
}

interface UseIntentOptions {
  onExecute: (commands: string[]) => void
}

export function useIntent({ onExecute }: UseIntentOptions): IntentState {
  const [status, setStatus] = useState<IntentStatus>('idle')
  const [plan, setPlan] = useState<IntentPlan | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [capabilities, setCapabilities] = useState<LlmCapabilities | null>(null)

  const planRef = useRef<IntentPlan | null>(null)
  planRef.current = plan
  const onExecuteRef = useRef(onExecute)
  onExecuteRef.current = onExecute

  useEffect(() => {
    void window.mynah.getLlmCapabilities().then(setCapabilities)
  }, [])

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
          // Nothing actionable — surface the model's note instead of a preview.
          setError(result.notes ?? 'Could not map that to a command')
          setStatus('error')
          return
        }
        setStatus('preview')
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err))
        setStatus('error')
      }
    })()
  }, [])

  const approve = useCallback(() => {
    const staged = planRef.current
    if (!staged || staged.commands.length === 0) return
    onExecuteRef.current(staged.commands.map((command) => command.command))
    setPlan(null)
    setStatus('idle')
  }, [])

  const cancel = useCallback(() => {
    setPlan(null)
    setError(null)
    setStatus('idle')
  }, [])

  return { status, plan, error, capabilities, interpret, approve, cancel }
}
