import { session } from 'electron'

/**
 * Allow microphone access for the HUD renderer. Without this, getUserMedia
 * silently fails or prompts inconsistently under Electron.
 */
export function grantMediaPermissions(): void {
  session.defaultSession.setPermissionRequestHandler((_webContents, permission, callback) => {
    if (permission === 'media' || permission === 'mediaKeySystem') {
      callback(true)
      return
    }
    callback(false)
  })

  session.defaultSession.setPermissionCheckHandler((_webContents, permission) => {
    return permission === 'media' || permission === 'mediaKeySystem'
  })
}
