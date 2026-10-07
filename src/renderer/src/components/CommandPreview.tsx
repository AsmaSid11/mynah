import { useEffect, useRef, useState } from 'react'
import { motion } from 'framer-motion'
import type { IntentPlan } from '../../../shared/types'

interface CommandPreviewProps {
  plan: IntentPlan
  autoRunSafe: boolean
  onApprove: () => void
  onCancel: () => void
}

const AUTORUN_DELAY_MS = 2000

export function CommandPreview({
  plan,
  autoRunSafe,
  onApprove,
  onCancel
}: CommandPreviewProps): React.JSX.Element {
  const blocked = plan.requiresConfirmation
  const autoRunning = autoRunSafe && !blocked
  const [remaining, setRemaining] = useState(AUTORUN_DELAY_MS)
  const [paused, setPaused] = useState(false)
  const remainingRef = useRef(AUTORUN_DELAY_MS)

  const onApproveRef = useRef(onApprove)
  onApproveRef.current = onApprove
  const onCancelRef = useRef(onCancel)
  onCancelRef.current = onCancel

  useEffect(() => {
    remainingRef.current = AUTORUN_DELAY_MS
    setRemaining(AUTORUN_DELAY_MS)
    setPaused(false)
  }, [plan])

  useEffect(() => {
    if (!autoRunning || paused) return
    const tick = setInterval(() => {
      remainingRef.current = Math.max(0, remainingRef.current - 50)
      setRemaining(remainingRef.current)
      if (remainingRef.current <= 0) {
        clearInterval(tick)
        onApproveRef.current()
      }
    }, 50)
    return () => clearInterval(tick)
  }, [autoRunning, paused, plan])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onCancelRef.current()
        return
      }
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        event.stopPropagation()
        onApproveRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [])

  const accent = blocked ? 'border-crimson/50 bg-crimson/5' : 'border-amber-glow/40 bg-amber-glow/5'
  const progress = autoRunning ? 1 - remaining / AUTORUN_DELAY_MS : 0

  return (
    <motion.div
      className={`no-drag border-t ${accent}`}
      initial={{ opacity: 0, height: 0 }}
      animate={{ opacity: 1, height: 'auto' }}
      exit={{ opacity: 0, height: 0 }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="flex items-center justify-between px-4 pt-2.5">
        <div className="flex items-center gap-2 text-[10px] tracking-[0.2em]">
          <span className={blocked ? 'text-crimson' : 'text-amber-glow'}>
            {blocked ? 'CONFIRM REQUIRED' : 'COMMAND PREVIEW'}
          </span>
          <span className="text-white/25">
            {plan.provider.toUpperCase()} · {plan.model} · {plan.latencyMs}ms
          </span>
        </div>
        <span className="truncate pl-3 text-[10px] tracking-[0.15em] text-white/25">
          “{plan.input}”
        </span>
      </div>

      <ul className="mt-2 space-y-1.5 px-4">
        {plan.commands.map((entry, index) => (
          <li key={`${index}-${entry.command}`} className="flex items-start gap-2.5">
            <span className="mt-0.5 w-4 shrink-0 text-right font-mono text-[10px] text-white/25">
              {index + 1}
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <code className="truncate font-mono text-xs text-cyan-term">{entry.command}</code>
                <span
                  className={[
                    'shrink-0 rounded border px-1.5 py-0.5 font-mono text-[9px] tracking-wider',
                    entry.riskLevel === 'destructive'
                      ? 'border-crimson/50 text-crimson'
                      : 'border-mint/40 text-mint'
                  ].join(' ')}
                >
                  {entry.riskLevel === 'destructive' ? 'DESTRUCTIVE' : 'SAFE'}
                </span>
              </div>
              {(entry.reason ?? entry.explanation) && (
                <div
                  className={[
                    'truncate text-[10px]',
                    entry.reason ? 'text-crimson/80' : 'text-white/30'
                  ].join(' ')}
                >
                  {entry.reason ?? entry.explanation}
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>

      {plan.notes && (
        <div className="mt-1.5 px-4 text-[10px] tracking-[0.15em] text-white/30">{plan.notes}</div>
      )}

      <div className="mt-2 flex items-center justify-between gap-3 px-4 pb-2.5">
        <span className="text-[10px] tracking-[0.18em] text-white/25">
          {blocked
            ? 'CTRL+ENTER TO RUN ANYWAY · ESC TO CANCEL'
            : autoRunning
              ? paused
                ? 'PAUSED · MOVE AWAY TO RESUME · ESC TO CANCEL'
                : 'AUTO-RUNNING · HOVER TO PAUSE · ESC TO CANCEL'
              : 'CTRL+ENTER TO RUN · ESC TO CANCEL'}
        </span>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded border border-white/15 px-2.5 py-1 text-[10px] tracking-[0.2em] text-white/50 transition-colors hover:bg-white/5"
          >
            CANCEL
          </button>
          <button
            type="button"
            onClick={onApprove}
            className={[
              'relative overflow-hidden rounded border px-2.5 py-1 text-[10px] tracking-[0.2em] transition-colors',
              blocked
                ? 'border-crimson/60 text-crimson hover:bg-crimson/15'
                : 'border-mint/50 text-mint hover:bg-mint/15'
            ].join(' ')}
          >
            {autoRunning && (
              <span
                className="absolute inset-y-0 left-0 bg-mint/20"
                style={{ width: `${progress * 100}%` }}
              />
            )}
            <span className="relative">{blocked ? 'RUN ANYWAY' : 'RUN'}</span>
          </button>
        </div>
      </div>
    </motion.div>
  )
}
