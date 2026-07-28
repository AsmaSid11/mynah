import { useCallback, useEffect, useState } from 'react'
import type { MynahSettings } from '../../../shared/types'

export interface SettingsState {
  settings: MynahSettings | null
  pickDirectory: () => void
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

  return { settings, pickDirectory }
}
