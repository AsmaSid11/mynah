# Mynah

Voice-operated terminal co-pilot for developers. Speak naturally in English, Hindi, or Hinglish — Mynah transcribes it, turns it into concrete shell commands, screens them for danger, and streams the output live in a floating tactical HUD.

**Phase 3 (current):** HUD + PTY daemon + STT + LLM intent parsing with safety guardrails and command preview. TTS and the SQLite activity log arrive in Phase 4.

## Stack

- Electron + electron-vite (main / preload / renderer / daemon entries)
- React 19, TypeScript, Tailwind CSS v4, Framer Motion
- node-pty (ConPTY on Windows) in an isolated Electron `utilityProcess`
- STT: Sarvam AI `saaras:v3` (codemix) + Whisper.cpp offline fallback
- Intent: Sarvam `sarvam-105b` (or Ollama / OpenAI / Gemini) with JSON-only responses

## Getting started

```bash
npm install
cp .env.example .env   # add SARVAM_API_KEY
npm run setup:whisper  # optional offline STT (~150 MB, Windows)
npm run dev
```

One Sarvam key powers both speech recognition and intent parsing. Alternatives:

| Capability | Options |
| --- | --- |
| STT | `SARVAM_API_KEY`, or Whisper.cpp offline via `npm run setup:whisper` |
| Intent | `SARVAM_API_KEY`, local Ollama (`OLLAMA_HOST`), `OPENAI_API_KEY`, or `GEMINI_API_KEY` |

The status bar reports both: `STT // SARVAM` and `LLM // SARVAM`.

## Controls

| Shortcut | Action |
| --- | --- |
| **Alt+Space** | Toggle HUD |
| **Ctrl+Space** (hold) | Push-to-talk — transcript is interpreted automatically |
| **Mic button** | Toggle recording |
| **Enter** | Smart submit: real commands run verbatim, natural language is interpreted |
| **Ctrl+Enter** | Force interpretation, even for something that looks like a command |
| **Esc** | Cancel recording / dismiss preview / hide HUD |
| **Up/Down** | Command history |

Enter decides using [`src/shared/command-detect.ts`](src/shared/command-detect.ts): `git status` and `./build.sh` run as-is, while `git status dikhao`, `गिट स्टेटस दिखाओ`, or `show me the last 5 commits` go to the LLM. The prompt marker changes from `❯` to `✦` and the hint reads `ENTER ↵ INTERPRET` so you always know which will happen. Prefix with `!` to force verbatim execution.

## Working directory

Every command runs in the directory shown in the status bar, and it persists across restarts. Change it two ways:

- **Type `cd <path>`** — intercepted by the main process (each command gets a fresh PTY, so a normal `cd` would otherwise be forgotten). Supports `..`, `~`, relative and absolute paths.
- **Click the path** in the status bar to open a native folder picker.

## How a voice command flows

```
speak -> STT transcript -> LLM plan (JSON) -> safety classifier -> preview -> PTY
```

- **Safe** plans (`git status`, `npm run dev`, `docker ps`) show a preview and auto-run after a short grace period. Press Esc during that window to abort.
- **Destructive** plans (`rm -rf`, `git push --force`, `DROP DATABASE`, `sudo …`) stop and require explicit confirmation in a red panel.
- Multi-step plans run **sequentially** and abort the moment a step exits non-zero.

Risk is decided by [`src/shared/safety.ts`](src/shared/safety.ts), not the model. The LLM's own `risk_level` can only *raise* risk, never lower it — so a model mistake cannot silently authorize a destructive command.

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run with hot reload |
| `npm run build` | Production build to `out/` |
| `npm run typecheck` | Typecheck all processes |
| `npm run setup:whisper` | Download whisper.cpp CLI + ggml-base model |
| `npm run smoke:daemon` | PTY daemon smoke test (build first) |
| `npm run smoke:intent` | Safety classifier + live intent planning (build first) |

## Configuration

All optional except a provider key — see [`.env.example`](.env.example).

| Variable | Default | Purpose |
| --- | --- | --- |
| `SARVAM_API_KEY` | — | Sarvam STT + LLM |
| `MYNAH_STT_ENGINE` | `auto` | `auto` \| `sarvam` \| `whisper` |
| `MYNAH_LLM_PROVIDER` | `auto` | `auto` \| `sarvam` \| `ollama` \| `openai` \| `gemini` |
| `MYNAH_LLM_MODEL` | provider default | Model override |
| `MYNAH_AUTORUN_SAFE` | `true` | Auto-execute all-safe plans |

## Architecture

```
src/
  shared/    Typed IPC contracts + safety classifier (used by main and renderer)
  main/      HUD window, tray, hotkey, daemon bridge, stt/ router, llm/ intent layer
  daemon/    PTY execution daemon
  preload/   contextBridge -> window.mynah
  renderer/  React HUD: waveform, voice bar, command preview, output stream
```

API keys and all model calls stay in the **main process**; the renderer only ever sees transcripts and vetted plans.
