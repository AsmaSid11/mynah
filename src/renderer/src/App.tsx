import { useEffect, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { HudShell } from './components/HudShell'
import { useSessions, type SequenceResult } from './hooks/useSessions'

export default function App(): React.JSX.Element {
  const [visible, setVisible] = useState(true)
  const [lastSequence, setLastSequence] = useState<SequenceResult | null>(null)
  const { sessions, run, runSequence, kill, write, interrupt, clear, setTerminalGeometry } = useSessions({
    onSequenceComplete: setLastSequence
  })

  useEffect(() => window.mynah.onVisibilityChange(setVisible), [])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setVisible(false)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <AnimatePresence onExitComplete={() => window.mynah.hideWindow()}>
      {visible && (
        <HudShell
          sessions={sessions}
          onRun={run}
          onRunSequence={runSequence}
          onKill={kill}
          onWrite={write}
          onInterrupt={interrupt}
          onClear={clear}
          onViewportSizeChange={setTerminalGeometry}
          lastSequence={lastSequence}
        />
      )}
    </AnimatePresence>
  )
}
