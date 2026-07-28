import { useEffect, useMemo, useRef } from 'react'
import type { CommandSession } from '../hooks/useSessions'
import { formatDuration, toPlainText } from '../lib/ansi'

interface OutputStreamProps {
  sessions: CommandSession[]
  onKill: (id: string) => void
}

export function OutputStream({ sessions, onKill }: OutputStreamProps): React.JSX.Element {
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickToBottom = useRef(true)

  const handleScroll = (): void => {
    const el = scrollRef.current
    if (!el) return
    stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 48
  }

  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) {
      el.scrollTop = el.scrollHeight
    }
  }, [sessions])

  if (sessions.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2">
        <span className="font-mono text-sm text-amber-glow/80">❯ mynah ready</span>
        <span className="text-[11px] tracking-[0.2em] text-white/25">
          TYPE A COMMAND · ENTER TO EXECUTE · VOICE ARRIVES IN PHASE 2
        </span>
      </div>
    )
  }

  return (
    <div ref={scrollRef} onScroll={handleScroll} className="flex-1 overflow-y-auto">
      {sessions.map((session) => (
        <SessionBlock key={session.id} session={session} onKill={onKill} />
      ))}
    </div>
  )
}

function SessionBlock({
  session,
  onKill
}: {
  session: CommandSession
  onKill: (id: string) => void
}): React.JSX.Element {
  const text = useMemo(() => toPlainText(session.output).trimEnd(), [session.output])

  return (
    <div className="border-b border-white/5 px-4 py-3">
      <div className="flex items-center gap-2">
        <span className="font-mono text-xs text-amber-glow">❯</span>
        <span className="flex-1 truncate font-mono text-xs text-cyan-term">{session.command}</span>
        {session.status === 'running' ? (
          <button
            onClick={() => onKill(session.id)}
            className="no-drag rounded border border-crimson/40 px-2 py-0.5 text-[10px] tracking-[0.2em] text-crimson transition-colors hover:bg-crimson/15"
          >
            KILL ■
          </button>
        ) : (
          <StatusChip session={session} />
        )}
      </div>
      {text && (
        <pre className="mt-2 select-text font-mono text-xs leading-relaxed break-words whitespace-pre-wrap text-white/70">
          {text}
        </pre>
      )}
      {session.status === 'running' && (
        <div className="mt-2 flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-mint" />
          <span className="text-[10px] tracking-[0.2em] text-mint/70">RUNNING</span>
        </div>
      )}
      {session.abortedSequence && (
        <div className="mt-2 text-[10px] tracking-[0.2em] text-crimson/80">
          REMAINING PLAN STEPS CANCELLED
        </div>
      )}
    </div>
  )
}

function StatusChip({ session }: { session: CommandSession }): React.JSX.Element {
  if (session.status === 'error') {
    return (
      <span className="rounded border border-crimson/40 px-2 py-0.5 font-mono text-[10px] text-crimson">
        SPAWN ERROR
      </span>
    )
  }

  const ok = session.status === 'success'
  const color = ok ? 'border-mint/40 text-mint' : 'border-crimson/40 text-crimson'
  const mark = ok ? '✓' : '✗'
  return (
    <span className={`rounded border px-2 py-0.5 font-mono text-[10px] ${color}`}>
      {mark} exit {session.exitCode}
      {session.durationMs !== undefined && ` · ${formatDuration(session.durationMs)}`}
    </span>
  )
}
