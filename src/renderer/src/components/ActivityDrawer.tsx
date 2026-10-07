import { useCallback, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { ActivityEntry, ActivityStatus } from '../../../shared/types'

interface ActivityDrawerProps {
  open: boolean
  onClose: () => void
  onRerun: (command: string) => void
}

export function ActivityDrawer({ open, onClose, onRerun }: ActivityDrawerProps): React.JSX.Element {
  const [entries, setEntries] = useState<ActivityEntry[]>([])
  const [total, setTotal] = useState(0)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState<ActivityStatus | 'all'>('all')
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const page = await window.mynah.queryActivity({
        search: search.trim() || undefined,
        status,
        limit: 80
      })
      setEntries(page.entries)
      setTotal(page.total)
    } finally {
      setLoading(false)
    }
  }, [search, status])

  useEffect(() => {
    if (!open) return
    void refresh()
    return window.mynah.onActivityChanged(() => {
      void refresh()
    })
  }, [open, refresh])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          className="no-drag absolute inset-y-0 right-0 z-20 flex w-[340px] flex-col border-l border-white/10 bg-charcoal-950/95 shadow-2xl shadow-black/50 backdrop-blur-md"
          initial={{ x: 40, opacity: 0 }}
          animate={{ x: 0, opacity: 1 }}
          exit={{ x: 40, opacity: 0 }}
          transition={{ duration: 0.18, ease: 'easeOut' }}
        >
          <header className="flex items-center justify-between border-b border-white/5 px-4 py-3">
            <div>
              <div className="text-[11px] font-semibold tracking-[0.3em] text-amber-glow">
                ACTIVITY
              </div>
              <div className="text-[10px] tracking-[0.15em] text-white/30">{total} ENTRIES</div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-white/15 px-2 py-1 text-[10px] tracking-[0.2em] text-white/50 hover:bg-white/5"
            >
              CLOSE
            </button>
          </header>

          <div className="flex gap-2 border-b border-white/5 px-3 py-2">
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Filter…"
              className="min-w-0 flex-1 bg-transparent font-mono text-xs text-white/80 outline-none placeholder:text-white/20"
            />
            <select
              value={status}
              onChange={(event) => setStatus(event.target.value as ActivityStatus | 'all')}
              className="rounded border border-white/10 bg-charcoal-900 px-1.5 py-1 text-[10px] tracking-[0.1em] text-white/50 outline-none"
            >
              <option value="all">ALL</option>
              <option value="success">OK</option>
              <option value="failed">FAIL</option>
              <option value="error">ERR</option>
              <option value="cancelled">SKIP</option>
            </select>
          </div>

          <div className="flex-1 overflow-y-auto">
            {loading && entries.length === 0 && (
              <div className="px-4 py-6 text-[10px] tracking-[0.2em] text-white/30">LOADING…</div>
            )}
            {!loading && entries.length === 0 && (
              <div className="px-4 py-6 text-[10px] tracking-[0.2em] text-white/30">
                NO ACTIVITY YET
              </div>
            )}
            {entries.map((entry) => (
              <ActivityRow
                key={entry.id}
                entry={entry}
                onRerun={onRerun}
                onDelete={() => void window.mynah.deleteActivity(entry.id).then(refresh)}
              />
            ))}
          </div>

          <footer className="flex items-center justify-between border-t border-white/5 px-4 py-2">
            <button
              type="button"
              onClick={() => void window.mynah.clearActivity().then(refresh)}
              className="text-[10px] tracking-[0.2em] text-crimson/70 hover:text-crimson"
            >
              CLEAR ALL
            </button>
            <span className="text-[10px] tracking-[0.15em] text-white/20">ESC TO CLOSE</span>
          </footer>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}

function ActivityRow({
  entry,
  onRerun,
  onDelete
}: {
  entry: ActivityEntry
  onRerun: (command: string) => void
  onDelete: () => void
}): React.JSX.Element {
  const tone =
    entry.status === 'success'
      ? 'text-mint'
      : entry.status === 'cancelled'
        ? 'text-white/30'
        : 'text-crimson'

  return (
    <div className="border-b border-white/5 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <span className={`font-mono text-[10px] tracking-[0.15em] ${tone}`}>
          {entry.status.toUpperCase()}
          {entry.exitCode !== null && entry.exitCode !== undefined ? ` · ${entry.exitCode}` : ''}
          {entry.durationMs !== null && entry.durationMs !== undefined
            ? ` · ${formatMs(entry.durationMs)}`
            : ''}
        </span>
        <span className="text-[10px] text-white/20">{formatTime(entry.createdAt)}</span>
      </div>
      {entry.input && (
        <div className="mt-1 truncate text-[10px] tracking-[0.05em] text-white/40">
          “{entry.input}”
        </div>
      )}
      {entry.command && (
        <code className="mt-1 block truncate font-mono text-xs text-cyan-term">{entry.command}</code>
      )}
      {entry.notes && !entry.command && (
        <div className="mt-1 text-[10px] text-white/40">{entry.notes}</div>
      )}
      <div className="mt-2 flex gap-2">
        {entry.command && (
          <button
            type="button"
            onClick={() => onRerun(entry.command!)}
            className="rounded border border-amber-glow/30 px-2 py-0.5 text-[10px] tracking-[0.15em] text-amber-glow/80 hover:bg-amber-glow/10"
          >
            RE-RUN
          </button>
        )}
        <button
          type="button"
          onClick={onDelete}
          className="rounded border border-white/10 px-2 py-0.5 text-[10px] tracking-[0.15em] text-white/30 hover:bg-white/5"
        >
          DELETE
        </button>
      </div>
    </div>
  )
}

function formatMs(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  return `${(ms / 1000).toFixed(1)}s`
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}
