import type { SttCapabilities, SttEngine } from '../../../shared/types'
import type { VoiceStatus } from '../hooks/useVoiceCapture'
import { Waveform } from './Waveform'

interface VoiceBarProps {
  status: VoiceStatus
  error: string | null
  engine: SttEngine | null
  capabilities: SttCapabilities | null
  analyser: AnalyserNode | null
  onToggle: () => void
}

export function VoiceBar({
  status,
  error,
  engine,
  capabilities,
  analyser,
  onToggle
}: VoiceBarProps): React.JSX.Element {
  const recording = status === 'recording'
  const transcribing = status === 'transcribing'
  const unavailable = capabilities !== null && capabilities.preferred === null

  const statusLabel = unavailable
    ? 'NO STT ENGINE — SET SARVAM_API_KEY OR RUN setup:whisper'
    : recording
      ? 'LISTENING… CTRL+SPACE TO STOP'
      : transcribing
        ? 'TRANSCRIBING…'
        : error
          ? error.toUpperCase()
          : engine
            ? `LAST ENGINE // ${engine.toUpperCase()}`
            : 'MIC OR CTRL+SPACE TO SPEAK'

  return (
    <div className="no-drag flex items-center gap-3 border-t border-white/5 bg-charcoal-900/40 px-4 py-2">
      <button
        type="button"
        onClick={onToggle}
        disabled={unavailable || transcribing}
        title={recording ? 'Stop recording' : 'Start recording'}
        className={[
          'relative flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors',
          recording
            ? 'border-mint/50 bg-mint/15 text-mint'
            : unavailable
              ? 'border-white/10 text-white/20'
              : 'border-amber-glow/40 text-amber-glow hover:bg-amber-glow/10'
        ].join(' ')}
      >
        {recording && (
          <span className="absolute inset-0 animate-ping rounded-full bg-mint/30" />
        )}
        <MicIcon recording={recording} />
      </button>

      <div className="min-w-0 flex-1">
        <Waveform analyser={analyser} active={recording} />
        <div
          className={[
            'mt-0.5 truncate text-[10px] tracking-[0.18em]',
            error ? 'text-crimson' : recording ? 'text-mint' : 'text-white/30'
          ].join(' ')}
        >
          {statusLabel}
        </div>
      </div>
    </div>
  )
}

function MicIcon({ recording }: { recording: boolean }): React.JSX.Element {
  if (recording) {
    return <span className="relative z-10 h-2.5 w-2.5 rounded-sm bg-mint" />
  }
  return (
    <svg
      className="relative z-10 h-4 w-4"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" y1="19" x2="12" y2="23" />
      <line x1="8" y1="23" x2="16" y2="23" />
    </svg>
  )
}
