# Mynah

Voice-operated terminal co-pilot for developers. Speak naturally in English, Hindi, or Hinglish — Mynah transcribes it, turns it into concrete shell commands, screens them for danger, runs them, speaks a short confirmation, and keeps a local history.

**Current build:** HUD + PTY + STT + LLM intent + safety + **Sarvam Bulbul TTS** + **SQLite activity log** + **interactive terminal input**.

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
| **Attached input bar** | Send stdin to the active command |
| **Ctrl+C** (attached bar) | Interrupt the active command |
| **TTS ON/OFF** (header) | Mute / unmute spoken confirmations |
| **LOG** | Open the activity drawer |
| Drag HUD edge/corner | Resize the terminal window |
| Click path in status bar | Change working directory |
| `cd <path>` | Change working directory |

## Highlights

- Default working directory is the **project folder** (not home) on first launch
- Smarter Enter routing (`start the server` → intent; `git add aur` → command)
- Planning timer while Sarvam thinks
- Autorun **pauses on hover**
- Friendlier LLM error messages
- Friendly no-credit guidance for Sarvam 402 responses
- One retry for empty model completions before surfacing an error

## Terminal UX

- **Real terminal rendering:** the live pane now uses `xterm`, so ANSI color/cursor output and progress-style updates render properly
- **Interactive stdin:** respond to prompts from the attached input bar and interrupt long-running commands with **Ctrl+C**
- **Resizable HUD:** window size/position is remembered between launches and PTY geometry follows the visible terminal size

## Activity + voice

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
| `npm run dist:win` | Build Windows installer + portable package |

## Windows packaging

`npm run dist:win` produces Windows artifacts in `dist/`.

- Repo `.env` files are **not** bundled into packaged builds.
- For a packaged app, set `SARVAM_API_KEY` in the user environment or place a `.env` file in Mynah's app data folder.
- Whisper resources are excluded from the default package to keep builds smaller; copy them in separately if you want offline STT in the packaged app.

See [`.env.example`](.env.example) for `MYNAH_TTS_*` and other options.
