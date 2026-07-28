import { useRef } from 'react'
import { motion } from 'framer-motion'
import type { CommandSession } from '../hooks/useSessions'
import { useVoiceCapture } from '../hooks/useVoiceCapture'
import { CommandInput, type CommandInputHandle } from './CommandInput'
import { OutputStream } from './OutputStream'
import { StatusBar } from './StatusBar'
import { VoiceBar } from './VoiceBar'

interface HudShellProps {
  sessions: CommandSession[]
  onRun: (command: string) => void
  onKill: (id: string) => void
  onClear: () => void
}

export function HudShell({ sessions, onRun, onKill, onClear }: HudShellProps): React.JSX.Element {
  const inputRef = useRef<CommandInputHandle>(null)
  const voice = useVoiceCapture({
    onTranscript: (transcript) => {
      inputRef.current?.setTranscript(transcript)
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
        onClear={onClear}
        listening={voice.status === 'recording'}
      />

      <StatusBar
        runningCount={runningCount}
        lastFinished={lastFinished}
        sttPreferred={voice.capabilities?.preferred ?? null}
      />
    </motion.div>
  )
}
