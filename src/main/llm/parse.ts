import type { RiskLevel } from '../../shared/types'

export interface RawPlannedCommand {
  command: string
  risk_level?: RiskLevel
  explanation?: string
}

export interface RawPlan {
  commands: RawPlannedCommand[]
  notes?: string
}

/**
 * Extracts the first JSON object/array from a model response. Models
 * occasionally wrap JSON in prose or ```json fences despite instructions,
 * so we recover instead of failing the whole request.
 */
function extractJson(text: string): string {
  const trimmed = text.trim()

  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i)
  const candidate = fenced ? fenced[1].trim() : trimmed

  if (candidate.startsWith('{') || candidate.startsWith('[')) return candidate

  const objectStart = candidate.indexOf('{')
  const arrayStart = candidate.indexOf('[')
  const start =
    objectStart === -1
      ? arrayStart
      : arrayStart === -1
        ? objectStart
        : Math.min(objectStart, arrayStart)
  if (start === -1) throw new Error('Model response contained no JSON')

  const opener = candidate[start]
  const closer = opener === '{' ? '}' : ']'
  const end = candidate.lastIndexOf(closer)
  if (end <= start) throw new Error('Model response contained no JSON')

  return candidate.slice(start, end + 1)
}

/** Normalizes the many shapes models return into a RawPlan. */
export function parsePlanResponse(text: string): RawPlan {
  const parsed: unknown = JSON.parse(extractJson(text))

  // Accept a bare array of commands (the Phase 3 spec shape).
  const rawCommands: unknown = Array.isArray(parsed)
    ? parsed
    : ((parsed as { commands?: unknown })?.commands ?? [])

  if (!Array.isArray(rawCommands)) {
    throw new Error('Model response had no "commands" array')
  }

  const commands: RawPlannedCommand[] = []
  for (const entry of rawCommands) {
    // Tolerate ["git status"] as well as [{ command: "git status" }].
    if (typeof entry === 'string') {
      if (entry.trim()) commands.push({ command: entry.trim() })
      continue
    }
    if (!entry || typeof entry !== 'object') continue

    const record = entry as Record<string, unknown>
    const command = typeof record.command === 'string' ? record.command.trim() : ''
    if (!command) continue

    const risk = record.risk_level ?? record.riskLevel
    commands.push({
      command,
      risk_level: risk === 'destructive' ? 'destructive' : risk === 'safe' ? 'safe' : undefined,
      explanation:
        typeof record.explanation === 'string' ? record.explanation.slice(0, 160) : undefined
    })
  }

  const notes =
    !Array.isArray(parsed) && typeof (parsed as { notes?: unknown })?.notes === 'string'
      ? ((parsed as { notes: string }).notes.trim() || undefined)
      : undefined

  return { commands, notes }
}
