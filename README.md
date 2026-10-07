# Mynah

Voice-operated terminal co-pilot for developers. Speak naturally in English, Hindi, or Hinglish — Mynah transcribes it, turns it into concrete shell commands, screens them for danger, runs them, speaks a short confirmation, and keeps a local history.

**Phase 4 (current):** HUD + PTY + STT + LLM intent + safety + **Sarvam Bulbul TTS** + **SQLite activity log**.

## Getting started

```bash
npm install
cp .env.example .env   # add SARVAM_API_KEY
npm run setup:whisper  # optional offline STT
npm run dev
```

One Sarvam key powers STT, intent, and TTS.

## Controls

| Shortcut / UI | Action |
| --- | --- |
| **Alt+Space** | Toggle HUD |
| **Ctrl+Space** (hold) | Push-to-talk |
| **Enter** | Smart submit (command vs intent) |
| **Ctrl+Enter** | Force interpretation |
| **TTS ON/OFF** (header) | Mute / unmute spoken confirmations |
| **LOG** | Open the activity drawer |
| Click path in status bar | Change working directory |
| `cd <path>` | Change working directory |

## What was polished (Phase 3)

- Default working directory is the **project folder** (not home) on first launch
- Smarter Enter routing (`start the server` → intent; `git add aur` → command)
- Planning timer while Sarvam thinks
- Autorun **pauses on hover**
- Friendlier LLM error messages

## Phase 4 features

- **TTS:** after each plan/command finishes, Bulbul speaks a short summary (“Showing git status.” / “Failed with exit 1…”)
- **Activity log:** SQLite DB in Electron userData; filterable drawer with re-run / delete / clear
- Every command (and refused intents) is persisted with cwd, exit code, duration, and output preview

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Hot reload |
| `npm run build` | Production build |
| `npm run typecheck` | Typecheck |
| `npm run setup:whisper` | Offline Whisper |
| `npm run smoke:daemon` | PTY smoke test |
| `npm run smoke:intent` | Safety + intent smoke test |

See [`.env.example`](.env.example) for `MYNAH_TTS_*` and other options.
