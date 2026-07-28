import { globalShortcut } from 'electron'

export const HOTKEY = 'Alt+Space'

/** Registers the global toggle hotkey. Returns false if the OS refused it. */
export function registerHotkey(onToggle: () => void): boolean {
  return globalShortcut.register(HOTKEY, onToggle)
}

export function unregisterHotkeys(): void {
  globalShortcut.unregisterAll()
}
