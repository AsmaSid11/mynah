import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { app } from 'electron'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type {
  ActivityEntry,
  ActivityPage,
  ActivityQuery,
  ActivityStatus,
  RiskLevel
} from '../../shared/types'

export interface ActivityInsert {
  batchId?: string | null
  kind: 'command' | 'intent'
  input?: string | null
  command?: string | null
  riskLevel?: RiskLevel | null
  explanation?: string | null
  cwd: string
  exitCode?: number | null
  durationMs?: number | null
  status: ActivityStatus
  provider?: string | null
  model?: string | null
  notes?: string | null
  spokenSummary?: string | null
  outputPreview?: string | null
}

/**
 * Local-first activity log backed by Electron's built-in `node:sqlite`
 * (DatabaseSync). No native rebuild required.
 */
class ActivityLog {
  private db: DatabaseSync | null = null

  open(): void {
    const dir = app.getPath('userData')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'activity.db')
    this.db = new DatabaseSync(path)
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS activity (
        id TEXT PRIMARY KEY,
        batch_id TEXT,
        created_at INTEGER NOT NULL,
        kind TEXT NOT NULL,
        input TEXT,
        command TEXT,
        risk_level TEXT,
        explanation TEXT,
        cwd TEXT NOT NULL,
        exit_code INTEGER,
        duration_ms INTEGER,
        status TEXT NOT NULL,
        provider TEXT,
        model TEXT,
        notes TEXT,
        spoken_summary TEXT,
        output_preview TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_activity_created ON activity(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_activity_status ON activity(status);
    `)
    console.log(`[mynah] activity log: ${path}`)
  }

  close(): void {
    this.db?.close()
    this.db = null
  }

  insert(entry: ActivityInsert): ActivityEntry {
    if (!this.db) throw new Error('Activity log is not open')
    const row: ActivityEntry = {
      id: randomUUID(),
      batchId: entry.batchId ?? null,
      createdAt: Date.now(),
      kind: entry.kind,
      input: entry.input ?? null,
      command: entry.command ?? null,
      riskLevel: entry.riskLevel ?? null,
      explanation: entry.explanation ?? null,
      cwd: entry.cwd,
      exitCode: entry.exitCode ?? null,
      durationMs: entry.durationMs ?? null,
      status: entry.status,
      provider: entry.provider ?? null,
      model: entry.model ?? null,
      notes: entry.notes ?? null,
      spokenSummary: entry.spokenSummary ?? null,
      outputPreview: entry.outputPreview ?? null
    }

    this.db
      .prepare(
        `INSERT INTO activity (
          id, batch_id, created_at, kind, input, command, risk_level, explanation,
          cwd, exit_code, duration_ms, status, provider, model, notes, spoken_summary, output_preview
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        row.id,
        row.batchId,
        row.createdAt,
        row.kind,
        row.input,
        row.command,
        row.riskLevel,
        row.explanation,
        row.cwd,
        row.exitCode,
        row.durationMs,
        row.status,
        row.provider,
        row.model,
        row.notes,
        row.spokenSummary,
        row.outputPreview
      )

    return row
  }

  query(query: ActivityQuery = {}): ActivityPage {
    if (!this.db) return { entries: [], total: 0 }

    const limit = Math.min(Math.max(query.limit ?? 50, 1), 200)
    const offset = Math.max(query.offset ?? 0, 0)
    const clauses: string[] = []
    const params: (string | number)[] = []

    if (query.status && query.status !== 'all') {
      clauses.push('status = ?')
      params.push(query.status)
    }

    if (query.search?.trim()) {
      clauses.push('(input LIKE ? OR command LIKE ? OR notes LIKE ? OR spoken_summary LIKE ?)')
      const like = `%${query.search.trim()}%`
      params.push(like, like, like, like)
    }

    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : ''
    const total = (
      this.db.prepare(`SELECT COUNT(*) AS c FROM activity ${where}`).get(...params) as {
        c: number
      }
    ).c

    const rows = this.db
      .prepare(
        `SELECT * FROM activity ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset) as Record<string, unknown>[]

    return { entries: rows.map(mapRow), total }
  }

  delete(id: string): void {
    this.db?.prepare('DELETE FROM activity WHERE id = ?').run(id)
  }

  clear(): void {
    this.db?.exec('DELETE FROM activity')
  }
}

function mapRow(row: Record<string, unknown>): ActivityEntry {
  return {
    id: String(row.id),
    batchId: (row.batch_id as string | null) ?? null,
    createdAt: Number(row.created_at),
    kind: row.kind as ActivityEntry['kind'],
    input: (row.input as string | null) ?? null,
    command: (row.command as string | null) ?? null,
    riskLevel: (row.risk_level as RiskLevel | null) ?? null,
    explanation: (row.explanation as string | null) ?? null,
    cwd: String(row.cwd),
    exitCode: row.exit_code === null || row.exit_code === undefined ? null : Number(row.exit_code),
    durationMs:
      row.duration_ms === null || row.duration_ms === undefined ? null : Number(row.duration_ms),
    status: row.status as ActivityStatus,
    provider: (row.provider as string | null) ?? null,
    model: (row.model as string | null) ?? null,
    notes: (row.notes as string | null) ?? null,
    spokenSummary: (row.spoken_summary as string | null) ?? null,
    outputPreview: (row.output_preview as string | null) ?? null
  }
}

export const activityLog = new ActivityLog()
