import type { CommandSession } from '../hooks/useSessions'
import { formatDuration } from '../lib/ansi'
import type { SttEngine } from '../../../shared/types'

interface StatusBarProps {
  runningCount: number
  lastFinished: CommandSession | undefined
  sttPreferred: SttEngine | null
}

export function StatusBar({
  runningCount,
  lastFinished,
  sttPreferred
}: StatusBarProps): React.JSX.Element {
  const shellLabel = window.mynah.platform === 'win32' ? 'POWERSHELL' : 'BASH/ZSH'
  const sttLabel = sttPreferred ? sttPreferred.toUpperCase() : 'NONE'

  return (
    <footer className="flex items-center justify-between border-t border-white/5 bg-charcoal-900/70 px-4 py-1.5 text-[10px] tracking-[0.15em]">
      <div className="flex items-center gap-4 text-white/30">
        <span className="flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 rounded-full bg-mint" />
          DAEMON LIVE
        </span>
        <span>SHELL // {shellLabel}</span>
        <span className={sttPreferred ? 'text-cyan-term/70' : 'text-crimson/70'}>
          STT // {sttLabel}
        </span>
      </div>
      <div className="flex items-center gap-4">
        {runningCount > 0 && <span className="text-cyan-term">{runningCount} RUNNING</span>}
        {lastFinished && lastFinished.exitCode !== undefined && (
          <span className={lastFinished.exitCode === 0 ? 'text-mint' : 'text-crimson'}>
            LAST EXIT {lastFinished.exitCode}
            {lastFinished.durationMs !== undefined &&
              ` · ${formatDuration(lastFinished.durationMs)}`}
          </span>
        )}
      </div>
    </footer>
  )
}
