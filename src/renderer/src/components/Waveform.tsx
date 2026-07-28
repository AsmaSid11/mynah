import { useEffect, useRef } from 'react'

interface WaveformProps {
  analyser: AnalyserNode | null
  active: boolean
}

/**
 * Real-time amplitude bars driven by the mic AnalyserNode.
 */
export function Waveform({ analyser, active }: WaveformProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const rafRef = useRef<number>(0)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const dpr = window.devicePixelRatio || 1
    const resize = (): void => {
      const { width, height } = canvas.getBoundingClientRect()
      canvas.width = Math.max(1, Math.floor(width * dpr))
      canvas.height = Math.max(1, Math.floor(height * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const data = new Uint8Array(analyser?.frequencyBinCount ?? 128)

    const draw = (): void => {
      const { width, height } = canvas.getBoundingClientRect()
      ctx.clearRect(0, 0, width, height)

      if (analyser && active) {
        analyser.getByteTimeDomainData(data)
      } else {
        data.fill(128)
      }

      const bars = 48
      const gap = 2
      const barWidth = (width - gap * (bars - 1)) / bars
      const mid = height / 2

      for (let i = 0; i < bars; i++) {
        const sampleIndex = Math.floor((i / bars) * data.length)
        const amplitude = Math.abs(data[sampleIndex] - 128) / 128
        const barHeight = Math.max(2, amplitude * height * 0.9)
        const x = i * (barWidth + gap)
        const y = mid - barHeight / 2

        const gradient = ctx.createLinearGradient(0, y, 0, y + barHeight)
        if (active) {
          gradient.addColorStop(0, '#00F5A0')
          gradient.addColorStop(1, '#FFB800')
        } else {
          gradient.addColorStop(0, 'rgba(255,255,255,0.12)')
          gradient.addColorStop(1, 'rgba(255,255,255,0.06)')
        }
        ctx.fillStyle = gradient
        ctx.beginPath()
        ctx.roundRect(x, y, barWidth, barHeight, 1)
        ctx.fill()
      }

      rafRef.current = requestAnimationFrame(draw)
    }

    rafRef.current = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(rafRef.current)
  }, [analyser, active])

  return (
    <canvas
      ref={canvasRef}
      className="h-10 w-full"
      aria-hidden
    />
  )
}
