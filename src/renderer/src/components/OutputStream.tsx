import { useEffect, useRef, useState } from 'react'
import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import type { TerminalGeometry } from '../../../shared/types'
import type { CommandSession } from '../hooks/useSessions'
import { formatDuration } from '../lib/ansi'

interface OutputStreamProps {
  sessions: CommandSession[]
  onKill: (id: string) => void
  onWrite: (id: string, data: string) => void
  onInterrupt: (id: string) => void
  onViewportSizeChange: (geometry: TerminalGeometry) => void
}

export function OutputStream({
  sessions,
  onKill,
  onWrite,
  onInterrupt,
  onViewportSizeChange
}: OutputStreamProps): React.JSX.Element {
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const latestSession = sessions[sessions.length - 1] ?? null

  useEffect(() => {
    if (!latestSession) return
    setSelectedId((current) => {
      if (current && sessions.some((session) => session.id === current)) return current
      return latestSession.id
    })
  }, [latestSession, sessions])

  if (sessions.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
        <span className="font-mono text-sm text-amber-glow/80">❯ mynah ready</span>
        <span className="text-[11px] tracking-[0.2em] text-white/35">
          TYPE TO RUN · ENTER TO SEND · CTRL+SPACE TO TALK
        </span>
        <span className="text-[10px] tracking-[0.18em] text-white/20">
          ALT+SPACE TO TOGGLE · LOG FOR HISTORY · TTS FOR VOICE CONFIRMATIONS
        </span>
      </div>
    )
  }

  const selectedSession =
    sessions.find((session) => session.id === selectedId) ?? latestSession
  const activeSession =
    [...sessions].reverse().find((session) => session.status === 'running') ?? null

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-white/5 px-4 py-3">
        <span className="font-mono text-xs text-amber-glow">❯</span>
        <span className="flex-1 truncate font-mono text-xs text-cyan-term">
          {selectedSession.command}
        </span>
        {selectedSession.status === 'running' ? (
          <button
            onClick={() => onKill(selectedSession.id)}
            className="no-drag rounded border border-crimson/40 px-2 py-0.5 text-[10px] tracking-[0.2em] text-crimson transition-colors hover:bg-crimson/15"
          >
            KILL ■
          </button>
        ) : (
          <StatusChip session={selectedSession} />
        )}
      </div>

      {selectedSession.abortedSequence && (
        <div className="border-b border-crimson/20 bg-crimson/5 px-4 py-1.5 text-[10px] tracking-[0.2em] text-crimson/80">
          REMAINING PLAN STEPS CANCELLED
        </div>
      )}

      <TerminalPane session={selectedSession} onViewportSizeChange={onViewportSizeChange} />

      {activeSession && (
        <AttachedInput
          session={activeSession}
          onWrite={onWrite}
          onInterrupt={onInterrupt}
          onFocusSession={() => setSelectedId(activeSession.id)}
        />
      )}

      {sessions.length > 1 && (
        <div className="border-t border-white/5 px-3 py-2">
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[...sessions].reverse().map((session) => {
              const selected = session.id === selectedSession.id
              const running = session.status === 'running'
              return (
                <button
                  key={session.id}
                  type="button"
                  onClick={() => setSelectedId(session.id)}
                  className={[
                    'no-drag min-w-0 shrink-0 rounded border px-2.5 py-1 text-left transition-colors',
                    selected
                      ? 'border-amber-glow/40 bg-amber-glow/8 text-white/90'
                      : 'border-white/10 text-white/45 hover:bg-white/5 hover:text-white/75'
                  ].join(' ')}
                >
                  <div className="truncate font-mono text-[10px]">{session.command}</div>
                  <div
                    className={[
                      'mt-1 text-[9px] tracking-[0.18em]',
                      running
                        ? 'text-cyan-term/80'
                        : session.exitCode === 0
                          ? 'text-mint/70'
                          : 'text-crimson/70'
                    ].join(' ')}
                  >
                    {running
                      ? 'RUNNING'
                      : session.exitCode === undefined
                        ? 'SPAWN ERROR'
                        : `EXIT ${session.exitCode}${
                            session.durationMs !== undefined
                              ? ` · ${formatDuration(session.durationMs)}`
                              : ''
                          }`}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function TerminalPane({
  session,
  onViewportSizeChange
}: {
  session: CommandSession
  onViewportSizeChange: (geometry: TerminalGeometry) => void
}): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const terminalRef = useRef<Terminal | null>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const terminal = new Terminal({
      allowTransparency: true,
      convertEol: false,
      cursorBlink: session.status === 'running',
      cursorStyle: 'block',
      disableStdin: true,
      fontFamily: 'JetBrains Mono, Cascadia Mono, Consolas, monospace',
      fontSize: 12,
      lineHeight: 1.45,
      scrollback: 5000,
      theme: {
        background: '#0b0c10',
        foreground: '#d8dee9',
        cursor: '#ffb800',
        selectionBackground: 'rgba(255,184,0,0.24)',
        black: '#0b0c10',
        red: '#ff4d4d',
        green: '#00f5a0',
        yellow: '#ffb800',
        blue: '#72b7ff',
        magenta: '#c792ea',
        cyan: '#00e5ff',
        white: '#d8dee9',
        brightBlack: '#4c566a',
        brightRed: '#ff6b6b',
        brightGreen: '#6ef7c4',
        brightYellow: '#ffd166',
        brightBlue: '#93c5fd',
        brightMagenta: '#d8b4fe',
        brightCyan: '#67e8f9',
        brightWhite: '#eceff4'
      }
    })
    const fitAddon = new FitAddon()
    terminal.loadAddon(fitAddon)
    terminal.open(host)
    terminalRef.current = terminal

    const syncGeometry = (): void => {
      fitAddon.fit()
      onViewportSizeChange({ cols: terminal.cols, rows: terminal.rows })
    }

    syncGeometry()
    const observer = new ResizeObserver(syncGeometry)
    observer.observe(host)

    return () => {
      observer.disconnect()
      terminal.dispose()
      terminalRef.current = null
    }
  }, [onViewportSizeChange])

  const writtenRef = useRef('')

  useEffect(() => {
    const terminal = terminalRef.current
    if (!terminal) return
    terminal.options.cursorBlink = session.status === 'running'

    if (session.output.startsWith(writtenRef.current)) {
      const delta = session.output.slice(writtenRef.current.length)
      if (delta) {
        terminal.write(delta)
        writtenRef.current = session.output
        terminal.scrollToBottom()
      }
      return
    }

    terminal.reset()
    terminal.write(session.output)
    writtenRef.current = session.output
    terminal.scrollToBottom()
  }, [session.id, session.output, session.status])

  useEffect(() => {
    writtenRef.current = ''
  }, [session.id])

  return <div ref={hostRef} className="no-drag min-h-0 flex-1 bg-charcoal-950 px-4 py-3" />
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

function AttachedInput({
  session,
  onWrite,
  onInterrupt,
  onFocusSession
}: {
  session: CommandSession
  onWrite: (id: string, data: string) => void
  onInterrupt: (id: string) => void
  onFocusSession: () => void
}): React.JSX.Element {
  const [value, setValue] = useState('')

  const sendLine = (): void => {
    if (!value) return
    onFocusSession()
    onWrite(session.id, `${value}\r`)
    setValue('')
  }

  return (
    <div className="no-drag flex items-center gap-2 border-t border-white/5 bg-charcoal-900/40 px-4 py-2">
      <span className="shrink-0 text-[10px] tracking-[0.18em] text-cyan-term/80">ATTACHED</span>
      <span className="hidden min-w-0 flex-1 truncate font-mono text-[10px] text-white/30 sm:block">
        {session.command}
      </span>
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            sendLine()
          } else if (event.key.toLowerCase() === 'c' && event.ctrlKey) {
            event.preventDefault()
            onInterrupt(session.id)
          }
        }}
        placeholder="Send input to running command…"
        className="min-w-0 flex-1 rounded border border-white/10 bg-black/20 px-2.5 py-1.5 font-mono text-xs text-white/85 outline-none placeholder:text-white/20 focus:border-cyan-term/40"
      />
      <button
        type="button"
        onClick={sendLine}
        disabled={!value}
        className="rounded border border-cyan-term/30 px-2 py-1 text-[10px] tracking-[0.18em] text-cyan-term/80 transition-colors hover:bg-cyan-term/10 disabled:border-white/10 disabled:text-white/20"
      >
        SEND
      </button>
      <button
        type="button"
        onClick={() => onInterrupt(session.id)}
        className="rounded border border-crimson/30 px-2 py-1 text-[10px] tracking-[0.18em] text-crimson transition-colors hover:bg-crimson/10"
      >
        CTRL+C
      </button>
    </div>
  )
}
