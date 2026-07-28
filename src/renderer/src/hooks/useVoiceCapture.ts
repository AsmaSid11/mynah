import { useCallback, useEffect, useRef, useState } from 'react'
import { encodeWav, startMicSession, type MicSession } from '../lib/audio'
import type { SttCapabilities, SttEngine } from '../../../shared/types'

export type VoiceStatus = 'idle' | 'recording' | 'transcribing' | 'error'

export interface VoiceState {
  status: VoiceStatus
  error: string | null
  engine: SttEngine | null
  capabilities: SttCapabilities | null
  analyser: AnalyserNode | null
  /** Last successful transcript (also pushed via onTranscript). */
  lastTranscript: string | null
  toggle: () => void
  start: () => void
  stop: () => void
}

interface UseVoiceCaptureOptions {
  onTranscript: (transcript: string, engine: SttEngine) => void
}

export function useVoiceCapture({ onTranscript }: UseVoiceCaptureOptions): VoiceState {
  const [status, setStatus] = useState<VoiceStatus>('idle')
  const [error, setError] = useState<string | null>(null)
  const [engine, setEngine] = useState<SttEngine | null>(null)
  const [capabilities, setCapabilities] = useState<SttCapabilities | null>(null)
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null)

  const sessionRef = useRef<MicSession | null>(null)
  const statusRef = useRef<VoiceStatus>('idle')
  const onTranscriptRef = useRef(onTranscript)
  onTranscriptRef.current = onTranscript

  useEffect(() => {
    statusRef.current = status
  }, [status])

  useEffect(() => {
    void window.mynah.getSttCapabilities().then(setCapabilities)
  }, [])

  // Keep main process informed so blur-to-hide stays disabled while hot.
  useEffect(() => {
    window.mynah.setRecording(status === 'recording' || status === 'transcribing')
    return () => window.mynah.setRecording(false)
  }, [status])

  const finishRecording = useCallback(async () => {
    const session = sessionRef.current
    sessionRef.current = null
    setAnalyser(null)
    if (!session) {
      setStatus('idle')
      return
    }

    setStatus('transcribing')
    setError(null)

    try {
      const samples = await session.stop()
      if (samples.length < TARGET_MIN_SAMPLES) {
        throw new Error('Recording too short — hold the mic a bit longer')
      }
      const wav = encodeWav(samples)
      const result = await window.mynah.transcribe(wav)
      setEngine(result.engine)
      setStatus('idle')
      onTranscriptRef.current(result.transcript, result.engine)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      setError(message)
      setStatus('error')
    }
  }, [])

  const start = useCallback(() => {
    if (statusRef.current === 'recording' || statusRef.current === 'transcribing') return

    void (async () => {
      setError(null)
      setEngine(null)
      try {
        const session = await startMicSession()
        sessionRef.current = session
        setAnalyser(session.analyser)
        setStatus('recording')
      } catch (err) {
        const message =
          err instanceof Error
            ? err.name === 'NotAllowedError'
              ? 'Microphone permission denied'
              : err.message
            : String(err)
        setError(message)
        setStatus('error')
      }
    })()
  }, [])

  const stop = useCallback(() => {
    if (statusRef.current !== 'recording') return
    void finishRecording()
  }, [finishRecording])

  const toggle = useCallback(() => {
    if (statusRef.current === 'recording') {
      stop()
    } else if (statusRef.current === 'idle' || statusRef.current === 'error') {
      start()
    }
  }, [start, stop])

  // Ctrl+Space push-to-talk while HUD is focused (Alt+Space stays HUD toggle).
  // Escape while recording cancels capture instead of dismissing the HUD.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && statusRef.current === 'recording') {
        event.preventDefault()
        event.stopPropagation()
        void (async () => {
          const session = sessionRef.current
          sessionRef.current = null
          setAnalyser(null)
          if (session) await session.stop().catch(() => undefined)
          setStatus('idle')
          setError('Recording cancelled')
        })()
        return
      }

      if (event.code !== 'Space' || !event.ctrlKey || event.altKey || event.metaKey) return
      if (event.repeat) return
      event.preventDefault()
      start()
    }
    const onKeyUp = (event: KeyboardEvent): void => {
      if (event.code !== 'Space' || !event.ctrlKey) return
      event.preventDefault()
      stop()
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    return () => {
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
    }
  }, [start, stop])

  return {
    status,
    error,
    engine,
    capabilities,
    analyser,
    lastTranscript: null,
    toggle,
    start,
    stop
  }
}

/** ~0.4s at 16 kHz — rejects accidental taps. */
const TARGET_MIN_SAMPLES = 16_000 * 0.4
