import { nativeImage, type NativeImage } from 'electron'

/**
 * Draws the tray icon programmatically (no binary assets): an Electric Amber
 * disc with a charcoal pupil — a nod to the mynah bird's eye.
 */
export function createTrayIcon(): NativeImage {
  const size = 32
  const buf = Buffer.alloc(size * size * 4)

  const cx = (size - 1) / 2
  const cy = (size - 1) / 2
  const outerR = size * 0.44
  const pupilR = size * 0.16

  // Amber #FFB800 and charcoal #0B0C10
  const amber = { r: 0xff, g: 0xb8, b: 0x00 }
  const charcoal = { r: 0x0b, g: 0x0c, b: 0x10 }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x - cx, y - cy)
      // 1px anti-aliased edge on the outer disc
      const alpha = Math.max(0, Math.min(1, outerR - dist + 0.5))
      if (alpha <= 0) continue

      const pupilMix = Math.max(0, Math.min(1, pupilR - dist + 0.5))
      const r = amber.r * (1 - pupilMix) + charcoal.r * pupilMix
      const g = amber.g * (1 - pupilMix) + charcoal.g * pupilMix
      const b = amber.b * (1 - pupilMix) + charcoal.b * pupilMix

      const i = (y * size + x) * 4
      // BGRA, premultiplied alpha
      buf[i] = Math.round(b * alpha)
      buf[i + 1] = Math.round(g * alpha)
      buf[i + 2] = Math.round(r * alpha)
      buf[i + 3] = Math.round(255 * alpha)
    }
  }

  const image = nativeImage.createFromBitmap(buf, { width: size, height: size, scaleFactor: 2 })
  image.setTemplateImage(false)
  return image
}
