import { useEffect, useImperativeHandle, useMemo, useRef, useState, forwardRef } from 'react'
import { detectInputMode, stripVerbatimPrefix } from '../../../shared/command-detect'

export interface CommandInputHandle {
  setTranscript: (text: string) => void
  focus: () => void
}

interface CommandInputProps {
  onRun: (command: string) => void
  /** Send natural language through the LLM intent layer instead of running it raw. */
  onInterpret: (input: string) => void
  onClear: () => void
  /** Soften placeholder while voice is active. */
  listening?: boolean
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

export const CommandInput = forwardRef<CommandInputHandle, CommandInputProps>(
  function CommandInput(
    { onRun, onInterpret, onClear, listening = false },
    ref
  ): React.JSX.Element {
    const [value, setValue] = useState('')
    const inputRef = useRef<HTMLInputElement>(null)
    const historyIndexRef = useRef(-1)
    const draftRef = useRef('')

    /** Drives both the Enter behavior and the live hint on the right. */
    const mode = useMemo(() => detectInputMode(value), [value])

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
        el.focus()
      })
    }

    useImperativeHandle(ref, () => ({
      setTranscript: (text: string) => {
        historyIndexRef.current = -1
        draftRef.current = ''
        placeCursorAtEnd(text.trim())
      },
      focus: () => inputRef.current?.focus()
    }))

    const remember = (command: string): void => {
      if (commandHistory[commandHistory.length - 1] !== command) {
        commandHistory.push(command)
      }
    }

    const reset = (): void => {
      historyIndexRef.current = -1
      draftRef.current = ''
      setValue('')
    }

    /** Enter: run verbatim if it looks like a command, otherwise interpret. */
    const submit = (): void => {
      const raw = value.trim()
      if (!raw) return

      if (raw === 'clear' || raw === 'cls') {
        onClear()
        reset()
        return
      }

      remember(raw)
      if (detectInputMode(raw) === 'intent') {
        onInterpret(raw)
      } else {
        onRun(stripVerbatimPrefix(raw))
      }
      reset()
    }

    /** Ctrl+Enter: always interpret, even if it looks like a command. */
    const forceInterpret = (): void => {
      const raw = value.trim()
      if (!raw) return
      remember(raw)
      onInterpret(stripVerbatimPrefix(raw))
      reset()
    }

    const navigateHistory = (direction: -1 | 1): void => {
      if (commandHistory.length === 0) return

      let index = historyIndexRef.current

      if (direction === -1) {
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
      // Don't steal Ctrl+Space (push-to-talk) from the voice hook.
      if (event.code === 'Space' && event.ctrlKey) return

      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        forceInterpret()
        return
      }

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

    const hint = !value.trim()
      ? 'ENTER ↵'
      : mode === 'intent'
        ? 'ENTER ↵ INTERPRET'
        : 'ENTER ↵ RUN'

    return (
      <div className="no-drag flex items-center gap-2.5 border-t border-white/5 bg-charcoal-900/50 px-4 py-3">
        <span className={mode === 'intent' && value.trim() ? 'font-mono text-sm text-cyan-term' : 'font-mono text-sm text-amber-glow'}>
          {mode === 'intent' && value.trim() ? '✦' : '❯'}
        </span>
        <input
          ref={inputRef}
          autoFocus
          spellCheck={false}
          value={value}
          onChange={(event) => {
            setValue(event.target.value)
            if (historyIndexRef.current !== -1) {
              historyIndexRef.current = -1
              draftRef.current = ''
            }
          }}
          onKeyDown={handleKeyDown}
          placeholder={
            listening ? 'listening…' : 'git status · or just say what you want …'
          }
          className="flex-1 bg-transparent font-mono text-sm text-white/90 caret-amber-glow outline-none placeholder:text-white/20"
        />
        <span
          className={[
            'shrink-0 text-[10px] tracking-[0.2em]',
            mode === 'intent' && value.trim() ? 'text-cyan-term/70' : 'text-white/20'
          ].join(' ')}
        >
          {hint}
        </span>
      </div>
    )
  }
)
