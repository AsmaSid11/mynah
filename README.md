# Mynah

*I owe this project to the mynah pecking around Gasha canteen (NIT Srinagar)*

Mynahs are famous for mimicking speech. This one mimics *intent*: hold a hotkey, speak in English, Hindi, or Hinglish, and it turns what you meant into real shell commands — screens them for danger, runs them in a live ConPTY, then speaks a short confirmation when it’s done. A floating HUD co-pilot on your desktop, not another chat window.

```text
  you  ──►  STT  ──►  intent  ──►  safety  ──►  ConPTY  ──►  xterm HUD
                         │                         │
                         └──── TTS confirmation ◄──┘
```

One Sarvam key powers STT, intent, and TTS. Drop in Whisper when you want offline ears.

---

## Quick start

```bash
npm install
cp .env.example .env   # set SARVAM_API_KEY
npm run setup:whisper  # optional offline STT
npm run dev
```

Toggle the HUD with **Alt+Space**. Hold **Ctrl+Space** to talk, or just type.

---

## What it feels like

| You say / type | Mynah does |
| --- | --- |
| `git status` | Runs it verbatim in PowerShell |
| `git status dikhao` | Interprets → `git status` |
| `show me the last 5 commits` | Plans → `git log -5 --oneline` |
| `sab node_modules hata do` | Plans a destructive delete → **pauses for confirm** |
| `start the server` | Intent → e.g. `npm run dev` |
| `$name = Read-Host 'Name'` | Spawns PTY, shows **ATTACHED** stdin bar |

Prefix with `!` to force verbatim shell: `!what is this`

---

## Architecture

```mermaid
flowchart LR
  subgraph HUD["Renderer · React HUD"]
    Voice[Push-to-talk]
    Input[Smart Enter]
    Xterm[xterm + FitAddon]
    Log[Activity drawer]
  end

  subgraph Main["Electron main"]
    STT[STT · Sarvam / Whisper]
    LLM[Intent · Sarvam / Ollama / …]
    Safety[Safety classifier]
    TTS[Bulbul TTS]
    DB[(SQLite activity log)]
  end

  subgraph Daemon["Daemon utility process"]
    PTY[node-pty · ConPTY]
  end

  Voice --> STT --> LLM --> Safety
  Input --> LLM
  Input -->|known command| Safety
  Safety -->|safe / confirmed| PTY
  PTY --> Xterm
  PTY --> TTS
  PTY --> DB
  Safety -->|refused| DB
```

| Layer | Role |
| --- | --- |
| **HUD** | Always-on-top glass terminal: voice bar, command input, live xterm, log drawer |
| **Main** | Hotkeys, STT, LLM planning, safety, TTS, settings, activity DB |
| **Daemon** | Isolated `node-pty` sessions — spawn, stream, stdin write, resize, kill |
| **Shared** | Input routing, safety heuristics, IPC types |

**Enter routing** decides command vs intent before any model call:

- Known binaries / PS cmdlets / shell syntax → run as-is  
- Natural language / Hinglish → LLM plan  
- Heuristics stay authoritative for danger — the model cannot downgrade a destructive command to “safe”

---

## Controls

| Shortcut / UI | Action |
| --- | --- |
| **Alt+Space** | Toggle HUD |
| **Ctrl+Space** (hold) | Push-to-talk |
| **Enter** | Smart submit (command vs intent) |
| **Ctrl+Enter** | Force interpretation |
| **Attached** bar | Send stdin to the running PTY |
| **Ctrl+C** (attached) | Interrupt the active command |
| **TTS ON/OFF** | Mute spoken confirmations |
| **LOG** | Open activity history |
| Drag edge/corner | Resize HUD (size remembered; PTY follows) |
| Click cwd in status bar | Change working directory |

---

## Examples

### Direct shell

```text
> echo "hello from mynah"
hello from mynah
✓ exit 0
♪ Done. echo "hello from mynah".
```

### Intent → plan → run

```text
> show me the last 5 commits
● INTERPRETING INTENT…
→ git log -5 --oneline
af773ee good message
414110a Add spoken confirmations…
…
✓ exit 0
♪ Showing the last five commits.
```

### Destructive — confirm first

```text
> sab node_modules hata do
→ Remove-Item -Recurse -Force node_modules   [destructive]
  Confirm to run · hover pauses autorun
```

### Interactive stdin

```text
> $name = Read-Host 'Name'; Write-Output "hello $name"
Name: _
[ATTACHED]  mynah  [SEND]  [CTRL+C]
Name: mynah
hello mynah
✓ exit 0
```

---

## Terminal UX

- **xterm** live pane — ANSI color, cursor, progress-style `\r` updates
- **Attached stdin** — answer `Read-Host`, password prompts, REPLs
- **Resizable HUD** — bounds persist; cols/rows resize the ConPTY live
- **Multi-session chips** — switch between concurrent runs
- Default cwd is the **project folder**, not home

---

## Voice + memory

- **TTS (Bulbul):** short spoken summary after each plan/command  
- **Activity log:** SQLite under Electron userData — filter, re-run, delete, clear  
- Every run (and refused intent) stores cwd, exit code, duration, output preview

---

## Config

Copy `.env.example` → `.env`:

| Variable | Purpose |
| --- | --- |
| `SARVAM_API_KEY` | STT + LLM + TTS |
| `MYNAH_STT_ENGINE` | `auto` · `sarvam` · `whisper` |
| `MYNAH_LLM_PROVIDER` | `auto` (sarvam → ollama → openai → gemini) |
| `MYNAH_AUTORUN_SAFE` | Autorun safe plans (`true` by default) |
| `MYNAH_TTS_SPEAKER` | Bulbul voice (`shubh`, `ritu`, …) |
| `MYNAH_TTS_LANGUAGE` | e.g. `en-IN` for Hinglish confirmations |

Friendly errors for Sarvam **402 / no credits**, rate limits, and empty model replies (retried once).

---

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Hot reload HUD + main + daemon |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc` for node + web |
| `npm run setup:whisper` | Download offline Whisper |
| `npm run smoke:daemon` | PTY / stdin / kill smoke |
| `npm run smoke:intent` | Routing + safety + live planning |
| `npm run dist:win` | Windows NSIS installer + portable exe |

### Windows package

```bash
npm run dist:win
```

Writes to `dist/`:

- `Mynah-Setup-0.1.0-x64.exe`
- `Mynah-Portable-0.1.0-x64.exe`

Repo `.env` is **never** bundled. For packaged apps, set `SARVAM_API_KEY` in the user environment or drop a `.env` into Mynah’s app data folder. Whisper binaries are excluded by default to keep the package lean.

---

## Stack

Electron · electron-vite · React 19 · TypeScript · Tailwind v4 · node-pty (ConPTY) · xterm.js · Sarvam (STT / LLM / Bulbul) · optional Whisper.cpp · SQLite

---
