# Mynah

Voice-operated terminal co-pilot for developers. Speak or type commands in a floating tactical HUD and watch them execute through a real PTY — output streamed live.

**Phase 2 (current):** HUD + PTY daemon + mic capture, live waveform, Sarvam AI / Whisper.cpp STT. Intent parsing, safety guardrails, TTS and history arrive in later phases.

## Stack

- Electron + electron-vite (main / preload / renderer / daemon entries)
- React 19, TypeScript, Tailwind CSS v4, Framer Motion
- node-pty (ConPTY on Windows) in an isolated Electron `utilityProcess`
- STT: Sarvam AI `saaras:v3` (codemix) + Whisper.cpp offline fallback

## Getting started

```bash
npm install
cp .env.example .env   # then add SARVAM_API_KEY if you have one
npm run setup:whisper  # optional offline STT (~150 MB download, Windows)
npm run dev
```

You need **at least one** STT engine:

1. **Sarvam (recommended for Hinglish)** — put `SARVAM_API_KEY` in `.env` from [dashboard.sarvam.ai](https://dashboard.sarvam.ai)
2. **Whisper offline** — `npm run setup:whisper`

The status bar shows `STT // SARVAM`, `WHISPER`, or `NONE`.

## Controls

| Shortcut | Action |
| --- | --- |
| **Alt+Space** | Toggle HUD |
| **Ctrl+Space** (hold) | Push-to-talk |
| **Mic button** | Toggle recording |
| **Enter** | Run command / transcript in the input |
| **Esc** | Dismiss HUD (cancels recording if active) |
| **Up/Down** | Command history |

Voice flow: record → waveform → transcript lands in the input → edit if needed → Enter to run. (Phase 3 will parse intent into shell commands automatically.)

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run with hot reload |
| `npm run build` | Production build to `out/` |
| `npm run typecheck` | Typecheck all processes |
| `npm run setup:whisper` | Download whisper.cpp CLI + ggml-base model |
| `npx electron scripts/daemon-smoke.cjs` | Automated daemon smoke test (build first) |

## Architecture

```
src/
  shared/    Typed IPC / STT contracts
  main/      HUD window, tray, hotkey, daemon bridge, STT router (Sarvam + Whisper)
  daemon/    PTY execution daemon
  preload/   contextBridge → window.mynah
  renderer/  React HUD: waveform, voice bar, command input, output stream
```

STT runs in the **main process** so API keys never enter the renderer. Audio is captured in the renderer (Web Audio), encoded as 16 kHz mono WAV, and sent over IPC for transcription.
