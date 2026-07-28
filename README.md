# Mynah

Voice-operated terminal co-pilot for developers. Speak (or for now, type) commands in a floating tactical HUD and watch them execute through a real PTY — output streamed live.

**Phase 1 (current):** HUD shell + PTY execution daemon. Voice, STT, intent parsing, safety guardrails, TTS and history arrive in later phases.

## Stack

- Electron + electron-vite (main / preload / renderer / daemon entries)
- React 19, TypeScript, Tailwind CSS v4, Framer Motion
- node-pty (prebuilt N-API binaries; ConPTY on Windows) running in an isolated Electron `utilityProcess`

## Getting started

```bash
npm install
npm run dev
```

The HUD appears centered near the top of the screen and Mynah sits in the system tray.

- **Alt+Space** — toggle the HUD from anywhere
- **Enter** — execute the typed command
- **Esc** — dismiss the HUD (it keeps running in the tray)
- **Up/Down** — command history
- `clear` / `cls` — clear finished sessions from the scrollback
- **KILL** button — terminate a running command

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Run with hot reload |
| `npm run build` | Production build to `out/` |
| `npm run typecheck` | Typecheck all processes |
| `npx electron scripts/daemon-smoke.cjs` | Automated daemon smoke test (build first) |

## Architecture

```
src/
  shared/    Typed message contracts (single source of truth for IPC)
  main/      App lifecycle, HUD window, tray, global hotkey, daemon bridge
  daemon/    PTY execution daemon (utilityProcess; swappable for a standalone daemon later)
  preload/   contextBridge exposing window.mynah to the renderer
  renderer/  React HUD: command input, streaming output, status bar
```

Each command runs in its own short-lived PTY (`powershell.exe -NoLogo -NoProfile -Command …` on Windows, `$SHELL -lc …` elsewhere), so sessions are isolated and exit codes unambiguous. The daemon speaks only the `DaemonRequest` / `DaemonEvent` protocol defined in `src/shared/types.ts`.
