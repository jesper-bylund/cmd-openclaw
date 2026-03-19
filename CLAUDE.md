# cmd-openclaw

Cross-platform desktop launcher for OpenClaw — always-on, summoned by hotkey, Raycast-style session viewer.

## Project Links
- Spec: ~/jesper-bylund/Projects/cmd-openclaw.md
- Linear: https://linear.app/bettereachday/project/cmd-openclaw-be9b73cd5d7a

## Tech Stack
- Tauri v2 (Rust backend + webview)
- React + TypeScript (frontend)
- Tailwind CSS v4 (styling)
- Zustand (state management)
- WebSocket to OpenClaw gateway (ws://127.0.0.1:18789)

## Build & Test
```bash
# Dev mode (frontend + Tauri)
cargo tauri dev

# Build for production
cargo tauri build

# Frontend only
npm run dev
```

## Structure
```
src/                  # React frontend
  components/         # UI components
  stores/             # Zustand stores
  hooks/              # Custom React hooks
  lib/                # Utilities
src-tauri/            # Rust backend
  src/
    main.rs           # Entry point
    lib.rs            # Plugin registration
docs/                 # Research & architecture docs
```

## Conventions
- Glassmorphism design (frosted glass, blur, transparency)
- Dark + light mode (system preference)
- Keyboard-first navigation
- All state flows through Zustand stores
- WebSocket connection managed in Rust backend, events forwarded to frontend via Tauri events