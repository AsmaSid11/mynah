import { useEffect, useRef, useState } from 'react'

interface CommandInputProps {
  onRun: (command: string) => void
  onClear: () => void
}

/**
 * Module-level so history survives HUD hide/show. The HUD unmounts on dismiss
 * (AnimatePresence), which would otherwise wipe a useRef inside the component.
 */
const commandHistory: string[] = []

function isArrowUp(event: React.KeyboardEvent): boolean {
  return event.key === 'ArrowUp' || event.code === 'ArrowUp'
}

function isArrowDown(event: React.KeyboardEvent): boolean {
  return event.key === 'ArrowDown' || event.code === 'ArrowDown'
}

export function CommandInput({ onRun, onClear }: CommandInputProps): React.JSX.Element {
  const [value, setValue] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const historyIndexRef = useRef(-1)
  const draftRef = useRef('')

  // Re-focus when the HUD remounts after Alt+Space / Esc.
  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  const placeCursorAtEnd = (text: string): void => {
    setValue(text)
    requestAnimationFrame(() => {
      const el = inputRef.current
      if (!el) return
      const len = text.length
      el.setSelectionRange(len, len)
    })
  }

  const submit = (): void => {
    const command = value.trim()
    if (!command) return

    if (command === 'clear' || command === 'cls') {
      onClear()
    } else {
      onRun(command)
      // Avoid consecutive duplicates (shell-style).
      if (commandHistory[commandHistory.length - 1] !== command) {
        commandHistory.push(command)
      }
    }

    historyIndexRef.current = -1
    draftRef.current = ''
    setValue('')
  }

  const navigateHistory = (direction: -1 | 1): void => {
    if (commandHistory.length === 0) return

    let index = historyIndexRef.current

    if (direction === -1) {
      // Leaving the live draft — stash it so ArrowDown can restore it.
      if (index === -1) {
        draftRef.current = value
        index = commandHistory.length - 1
      } else {
        index = Math.max(0, index - 1)
      }
    } else {
      if (index === -1) return
      index += 1
      if (index >= commandHistory.length) {
        historyIndexRef.current = -1
        placeCursorAtEnd(draftRef.current)
        return
      }
    }

    historyIndexRef.current = index
    placeCursorAtEnd(commandHistory[index])
  }

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === 'Enter') {
      event.preventDefault()
      submit()
      return
    }

    if (isArrowUp(event)) {
      event.preventDefault()
      event.stopPropagation()
      navigateHistory(-1)
      return
    }

    if (isArrowDown(event)) {
      event.preventDefault()
      event.stopPropagation()
      navigateHistory(1)
    }
  }

  return (
    <div className="no-drag flex items-center gap-2.5 border-t border-white/5 bg-charcoal-900/50 px-4 py-3">
      <span className="font-mono text-sm text-amber-glow">❯</span>
      <input
        ref={inputRef}
        autoFocus
        spellCheck={false}
        value={value}
        onChange={(event) => {
          setValue(event.target.value)
          // Typing abandons history browse mode.
          if (historyIndexRef.current !== -1) {
            historyIndexRef.current = -1
            draftRef.current = ''
          }
        }}
        onKeyDown={handleKeyDown}
        placeholder="git status · npm run dev · ping localhost …"
        className="flex-1 bg-transparent font-mono text-sm text-white/90 caret-amber-glow outline-none placeholder:text-white/20"
      />
      <span className="text-[10px] tracking-[0.2em] text-white/20">ENTER ↵</span>
    </div>
  )
}
