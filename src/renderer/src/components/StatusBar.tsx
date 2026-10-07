import type { CommandSession } from '../hooks/useSessions'
import { formatDuration } from '../lib/ansi'
import type { LlmCapabilities, MynahSettings, SttEngine } from '../../../shared/types'

interface StatusBarProps {
  runningCount: number
  lastFinished: CommandSession | undefined
  sttPreferred: SttEngine | null
  llm: LlmCapabilities | null
  settings: MynahSettings | null
  onPickDirectory: () => void
  onOpenLog: () => void
}

function shortenPath(path: string): string {
  const parts = path.split(/[\\/]/).filter(Boolean)
  if (parts.length <= 2) return path
  const root = /^[a-z]:$/i.test(parts[0]) ? `${parts[0]}\\` : ''
  return `${root}…\\${parts.slice(-2).join('\\')}`
}

export function StatusBar({
  runningCount,
  lastFinished,
  sttPreferred,
  llm,
  settings,
  onPickDirectory,
  onOpenLog
}: StatusBarProps): React.JSX.Element {
  const sttLabel = sttPreferred ? sttPreferred.toUpperCase() : 'NONE'
  const llmLabel = llm?.preferred ? llm.preferred.toUpperCase() : 'NONE'

  return (
    <footer className="flex items-center justify-between gap-3 border-t border-white/5 bg-charcoal-900/70 px-4 py-1.5 text-[10px] tracking-[0.15em]">
      <div className="flex min-w-0 items-center gap-3 text-white/30">
        <span className="flex shrink-0 items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-mint" />
          LIVE
        </span>
        <button
          type="button"
          onClick={onPickDirectory}
          title={settings ? `${settings.cwd}\n\nClick to change · or type: cd <path>` : undefined}
          className="no-drag min-w-0 max-w-[200px] shrink truncate text-left font-mono text-[10px] text-white/40 transition-colors hover:text-amber-glow"
        >
          {settings ? shortenPath(settings.cwd) : '…'}
        </button>
        <span className={`shrink-0 ${sttPreferred ? 'text-cyan-term/70' : 'text-crimson/70'}`}>
          {sttLabel}
        </span>
        <span
          className={`shrink-0 ${llm?.preferred ? 'text-amber-glow/70' : 'text-crimson/70'}`}
          title={llm?.model ?? undefined}
        >
          {llmLabel}
        </span>
      </div>
      <div className="flex shrink-0 items-center gap-3">
        {runningCount > 0 && <span className="text-cyan-term">{runningCount} RUN</span>}
        {lastFinished && lastFinished.exitCode !== undefined && (
          <span className={lastFinished.exitCode === 0 ? 'text-mint' : 'text-crimson'}>
            {lastFinished.exitCode}
            {lastFinished.durationMs !== undefined && ` · ${formatDuration(lastFinished.durationMs)}`}
          </span>
        )}
        <button
          type="button"
          onClick={onOpenLog}
          className="no-drag text-white/30 transition-colors hover:text-amber-glow"
        >
          LOG
        </button>
      </div>
    </footer>
  )
}
