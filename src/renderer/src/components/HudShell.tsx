import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { CommandSession, SequenceResult } from '../hooks/useSessions'
import type { IntentPlan, TerminalGeometry } from '../../../shared/types'
import { useVoiceCapture } from '../hooks/useVoiceCapture'
import { useIntent } from '../hooks/useIntent'
import { useSettings } from '../hooks/useSettings'
import { buildClientSpokenSummary } from '../lib/tts'
import { CommandInput, type CommandInputHandle } from './CommandInput'
import { CommandPreview } from './CommandPreview'
import { ActivityDrawer } from './ActivityDrawer'
import { OutputStream } from './OutputStream'
import { StatusBar } from './StatusBar'
import { VoiceBar } from './VoiceBar'

interface HudShellProps {
  sessions: CommandSession[]
  onRun: (command: string) => void
  onRunSequence: (
    commands: string[],
    meta?: { input?: string; provider?: string; model?: string; plan?: IntentPlan }
  ) => void
  onKill: (id: string) => void
  onWrite: (id: string, data: string) => void
  onInterrupt: (id: string) => void
  onClear: () => void
  onViewportSizeChange: (geometry: TerminalGeometry) => void
  /** Latest sequence completion from useSessions — triggers TTS. */
  lastSequence: SequenceResult | null
}

export function HudShell({
  sessions,
  onRun,
  onRunSequence,
  onKill,
  onWrite,
  onInterrupt,
  onClear,
  onViewportSizeChange,
  lastSequence
}: HudShellProps): React.JSX.Element {
  const inputRef = useRef<CommandInputHandle>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [lastSpoken, setLastSpoken] = useState<string | null>(null)
  const spokenBatchRef = useRef<string | null>(null)

  const { settings, pickDirectory, toggleMute } = useSettings()

  useEffect(() => {
    if (!lastSequence) return
    if (spokenBatchRef.current === lastSequence.batchId) return
    spokenBatchRef.current = lastSequence.batchId

    const summary = buildClientSpokenSummary({
      input: lastSequence.input,
      commands: lastSequence.commands,
      exitCode: lastSequence.exitCodes[lastSequence.exitCodes.length - 1] ?? null,
      success: lastSequence.success,
      aborted: lastSequence.aborted
    })
    setLastSpoken('♪ synthesizing…')

    void (async () => {
      try {
        const result = await window.mynah.speak(summary)
        if (!result) {
          setLastSpoken(
            settings?.ttsMuted ? `♪ muted — ${summary}` : `♪ TTS unavailable — ${summary}`
          )
          return
        }
        setLastSpoken(result.played ? `♪ ${summary}` : `♪ silent — ${summary}`)
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        setLastSpoken(`♪ failed — ${message}`)
        console.warn('[mynah] TTS failed:', error)
      }
    })()
  }, [lastSequence, settings?.ttsMuted])

  const intent = useIntent({
    onExecute: (commands, plan) => {
      onRunSequence(commands, {
        input: plan.input,
        provider: plan.provider,
        model: plan.model,
        plan
      })
    }
  })

  const voice = useVoiceCapture({
    onTranscript: (transcript) => {
      inputRef.current?.setTranscript(transcript)
      intent.interpret(transcript)
    }
  })

  const runningCount = sessions.filter((s) => s.status === 'running').length
  const lastFinished = [...sessions].reverse().find((s) => s.status !== 'running')

  const handleRerun = useCallback(
    (command: string) => {
      setLogOpen(false)
      onRun(command)
    },
    [onRun]
  )

  return (
    <motion.div
      className="relative flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-charcoal-950/85 shadow-2xl shadow-black/60"
      initial={{ opacity: 0, y: -16, scale: 0.97 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: -10, scale: 0.97 }}
      transition={{ duration: 0.18, ease: 'easeOut' }}
    >
      <header className="drag-region flex items-center justify-between border-b border-white/5 px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-2.5 w-2.5">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-glow/60" />
            <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-amber-glow" />
          </span>
          <span className="text-[11px] font-semibold tracking-[0.35em] text-amber-glow">MYNAH</span>
          <span className="text-[10px] tracking-[0.2em] text-white/30">VOICE COMMAND DESK</span>
        </div>
        <div className="no-drag flex items-center gap-2 text-[10px] tracking-[0.15em] text-white/30">
          <button
            type="button"
            onClick={() => void toggleMute()}
            title={settings?.ttsMuted ? 'Unmute TTS' : 'Mute TTS'}
            className={[
              'rounded border px-2 py-1 transition-colors',
              settings?.ttsMuted
                ? 'border-white/10 text-white/25'
                : 'border-amber-glow/30 text-amber-glow/80 hover:bg-amber-glow/10'
            ].join(' ')}
          >
            {settings?.ttsMuted ? 'TTS OFF' : 'TTS ON'}
          </button>
          <button
            type="button"
            onClick={() => setLogOpen(true)}
            className="rounded border border-white/15 px-2 py-1 text-white/50 transition-colors hover:bg-white/5 hover:text-white/80"
          >
            LOG
          </button>
          <span className="text-amber-glow/60">ALT+SPACE</span>
        </div>
      </header>

      <OutputStream
        sessions={sessions}
        onKill={onKill}
        onWrite={onWrite}
        onInterrupt={onInterrupt}
        onViewportSizeChange={onViewportSizeChange}
      />

      <AnimatePresence initial={false}>
        {intent.status === 'preview' && intent.plan && (
          <CommandPreview
            plan={intent.plan}
            autoRunSafe={intent.capabilities?.autoRunSafe ?? true}
            onApprove={intent.approve}
            onCancel={intent.cancel}
          />
        )}
      </AnimatePresence>

      {intent.status === 'planning' && (
        <div className="flex items-center gap-2 border-t border-white/5 px-4 py-1.5 text-[10px] tracking-[0.2em] text-cyan-term">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-term" />
          INTERPRETING INTENT… {(intent.planningMs / 1000).toFixed(1)}s
        </div>
      )}

      {intent.status === 'error' && intent.error && (
        <div className="flex items-center justify-between gap-3 border-t border-crimson/30 bg-crimson/5 px-4 py-1.5">
          <span className="truncate text-[10px] tracking-[0.15em] text-crimson">{intent.error}</span>
          <button
            type="button"
            onClick={intent.cancel}
            className="shrink-0 rounded border border-white/15 px-2 py-0.5 text-[10px] tracking-[0.2em] text-white/50 hover:bg-white/5"
          >
            DISMISS
          </button>
        </div>
      )}

      {lastSpoken && (
        <div className="truncate border-t border-white/5 px-4 py-1 text-[10px] tracking-[0.15em] text-white/25">
          ♪ {lastSpoken}
        </div>
      )}

      <VoiceBar
        status={voice.status}
        error={voice.error}
        engine={voice.engine}
        capabilities={voice.capabilities}
        analyser={voice.analyser}
        onToggle={voice.toggle}
      />

      <CommandInput
        ref={inputRef}
        onRun={onRun}
        onInterpret={intent.interpret}
        onClear={onClear}
        listening={voice.status === 'recording'}
      />

      <StatusBar
        runningCount={runningCount}
        lastFinished={lastFinished}
        sttPreferred={voice.capabilities?.preferred ?? null}
        llm={intent.capabilities}
        settings={settings}
        onPickDirectory={pickDirectory}
        onOpenLog={() => setLogOpen(true)}
      />

      <ActivityDrawer open={logOpen} onClose={() => setLogOpen(false)} onRerun={handleRerun} />
    </motion.div>
  )
}
