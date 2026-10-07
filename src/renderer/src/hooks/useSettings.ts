import { useCallback, useEffect, useState } from 'react'
import type { MynahSettings } from '../../../shared/types'

export interface SettingsState {
  settings: MynahSettings | null
  pickDirectory: () => void
  toggleMute: () => Promise<void>
}

export function useSettings(): SettingsState {
  const [settings, setSettings] = useState<MynahSettings | null>(null)

  useEffect(() => {
    void window.mynah.getSettings().then(setSettings)
    return window.mynah.onSettingsChanged(setSettings)
  }, [])

  const pickDirectory = useCallback(() => {
    void window.mynah.pickWorkingDirectory().then((next) => {
      if (next) setSettings(next)
    })
  }, [])

  const toggleMute = useCallback(async () => {
    const next = await window.mynah.setTtsMuted(!(settings?.ttsMuted ?? false))
    setSettings(next)
  }, [settings?.ttsMuted])

  return { settings, pickDirectory, toggleMute }
}
