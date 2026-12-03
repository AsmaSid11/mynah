/* eslint-disable no-control-regex */
const OSC_SEQUENCE = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g
const SINGLE_CHAR_ESCAPE = /\x1b[@-Z\\-_]/g

/**
 * Strips ANSI escape sequences and normalizes line endings so raw ConPTY
 * output renders as plain text. (A real terminal emulator arrives in a later
 * phase; Phase 1 favors readable scrollback.)
 */
export function toPlainText(raw: string): string {
  return renderAnsiToPlainText(raw.replace(OSC_SEQUENCE, '').replace(/\x07/g, ''))
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`
  return `${Math.floor(ms / 60_000)}m ${Math.round((ms % 60_000) / 1000)}s`
}

function renderAnsiToPlainText(raw: string): string {
  const screen: string[][] = [[]]
  let row = 0
  let col = 0

  const ensureRow = (targetRow: number): string[] => {
    while (screen.length <= targetRow) screen.push([])
    return screen[targetRow]
  }

  const put = (char: string): void => {
    const line = ensureRow(row)
    while (line.length < col) line.push(' ')
    line[col] = char
    col += 1
  }

  const clearScreen = (): void => {
    screen.length = 1
    screen[0] = []
  }

  for (let index = 0; index < raw.length; index += 1) {
    const char = raw[index]

    if (char === '\x1b') {
      const next = raw[index + 1]

      if (next === '[') {
        const match = /^\x1b\[([0-9;?]*)([ -/]*)([@-~])/.exec(raw.slice(index))
        if (match) {
          applyCsi(match[1], match[3], {
            get row() {
              return row
            },
            set row(value: number) {
              row = Math.max(0, value)
            },
            get col() {
              return col
            },
            set col(value: number) {
              col = Math.max(0, value)
            },
            ensureRow,
            clearScreen
          })
          index += match[0].length - 1
          continue
        }
      }

      if (SINGLE_CHAR_ESCAPE.test(raw.slice(index, index + 2))) {
        index += 1
        continue
      }
    }

    if (char === '\r') {
      col = 0
      continue
    }

    if (char === '\n') {
      row += 1
      ensureRow(row)
      continue
    }

    if (char >= ' ' && char !== '\x7f') {
      put(char)
    }
  }

  let lastNonEmptyRow = screen.length - 1
  while (lastNonEmptyRow >= 0 && screen[lastNonEmptyRow].join('').trimEnd() === '') {
    lastNonEmptyRow -= 1
  }

  return screen
    .slice(0, lastNonEmptyRow + 1)
    .map((line) => line.join('').trimEnd())
    .join('\n')
}

function applyCsi(
  rawParams: string,
  final: string,
  cursor: {
    row: number
    col: number
    ensureRow: (targetRow: number) => string[]
    clearScreen: () => void
  }
): void {
  const params = rawParams
    .replace(/^\?/, '')
    .split(';')
    .filter(Boolean)
    .map((value) => Number.parseInt(value, 10))

  switch (final) {
    case 'A':
      cursor.row -= params[0] ?? 1
      return
    case 'B':
      cursor.row += params[0] ?? 1
      cursor.ensureRow(cursor.row)
      return
    case 'C':
      cursor.col += params[0] ?? 1
      return
    case 'D':
      cursor.col -= params[0] ?? 1
      return
    case 'H':
    case 'f':
      cursor.row = (params[0] ?? 1) - 1
      cursor.col = (params[1] ?? 1) - 1
      cursor.ensureRow(cursor.row)
      return
    case 'J':
      if ((params[0] ?? 0) >= 2) {
        cursor.clearScreen()
        cursor.row = 0
        cursor.col = 0
      }
      return
    case 'K': {
      const line = cursor.ensureRow(cursor.row)
      const mode = params[0] ?? 0
      if (mode === 2) {
        line.length = 0
      } else {
        line.length = Math.min(line.length, cursor.col)
      }
      return
    }
    default:
      return
  }
}
