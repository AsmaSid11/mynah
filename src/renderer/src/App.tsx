import { useEffect, useState } from 'react'
import { AnimatePresence } from 'framer-motion'
import { HudShell } from './components/HudShell'
import { useSessions } from './hooks/useSessions'

export default function App(): React.JSX.Element {
  const [visible, setVisible] = useState(true)
  const { sessions, run, runSequence, kill, clear } = useSessions()

  useEffect(() => window.mynah.onVisibilityChange(setVisible), [])

  // Escape dismisses the HUD. Voice capture and the command preview intercept
  // Escape first (capture phase) so it cancels those instead.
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
          onClear={clear}
        />
      )}
    </AnimatePresence>
  )
}
