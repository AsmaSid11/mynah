import { useRef } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { CommandSession } from '../hooks/useSessions'
import { useVoiceCapture } from '../hooks/useVoiceCapture'
import { useIntent } from '../hooks/useIntent'
import { useSettings } from '../hooks/useSettings'
import { CommandInput, type CommandInputHandle } from './CommandInput'
import { CommandPreview } from './CommandPreview'
import { OutputStream } from './OutputStream'
import { StatusBar } from './StatusBar'
import { VoiceBar } from './VoiceBar'

interface HudShellProps {
  sessions: CommandSession[]
  onRun: (command: string) => void
  onRunSequence: (commands: string[]) => void
  onKill: (id: string) => void
  onClear: () => void
}

export function HudShell({
  sessions,
  onRun,
  onRunSequence,
  onKill,
  onClear
}: HudShellProps): React.JSX.Element {
  const inputRef = useRef<CommandInputHandle>(null)

  const { settings, pickDirectory } = useSettings()
  const intent = useIntent({ onExecute: onRunSequence })

  const voice = useVoiceCapture({
    onTranscript: (transcript) => {
      // Show what was heard, then let the intent layer plan from it.
      inputRef.current?.setTranscript(transcript)
      intent.interpret(transcript)
    }
  })

  const runningCount = sessions.filter((s) => s.status === 'running').length
  const lastFinished = [...sessions].reverse().find((s) => s.status !== 'running')

  return (
    <motion.div
      className="flex h-full flex-col overflow-hidden rounded-xl border border-white/10 bg-charcoal-950/85 shadow-2xl shadow-black/60"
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
        <div className="flex items-center gap-3 text-[10px] tracking-[0.15em] text-white/30">
          <span>CTRL+SPACE MIC</span>
          <span className="text-amber-glow/60">ALT+SPACE</span>
        </div>
      </header>

      <OutputStream sessions={sessions} onKill={onKill} />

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
          INTERPRETING INTENT…
        </div>
      )}

      {intent.status === 'error' && intent.error && (
        <div className="flex items-center justify-between gap-3 border-t border-crimson/30 bg-crimson/5 px-4 py-1.5">
          <span className="truncate text-[10px] tracking-[0.15em] text-crimson">
            {intent.error}
          </span>
          <button
            type="button"
            onClick={intent.cancel}
            className="shrink-0 rounded border border-white/15 px-2 py-0.5 text-[10px] tracking-[0.2em] text-white/50 hover:bg-white/5"
          >
            DISMISS
          </button>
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
      />
    </motion.div>
  )
}
