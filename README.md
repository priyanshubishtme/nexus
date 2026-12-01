# NEXUS — Personal Digital Operating System

> **My Mind. My World. My System.**

NEXUS is a private, local-first, single-user personal OS: journal, missions and habits, projects, a knowledge graph with flashcards, finances, memories, skill tree, an idea canvas and an encrypted vault. It has a cinematic interface (boot sequence, a procedural 3D AI core, animated backgrounds, dock, radial menu and command palette). **NEXUS Intelligence** is a deterministic command engine that runs in your browser. It is not an AI model, and it makes no network calls beyond your own NEXUS server.

All demonstration data is fictional.

## Quick start

Requirements: **Node.js ≥ 24** (uses built-in `node:sqlite` and native TypeScript type stripping; no native addons).

```bash
npm install
npm run init          # create the single Architect account (no public registration exists)
npm run seed:demo     # optional: load fictional demo data
npm run dev           # API on 127.0.0.1:4317, UI on http://127.0.0.1:5173
```

Production (single process, serves the built UI with a strict CSP):

```bash
npm run build
npm start             # http://127.0.0.1:4317
```

Configuration lives in `.env` (see `.env.example`): bind host and port, data directory, secure cookies, session idle and max lifetime, allowed origins. Never commit `.env`.

## Modules

| # | Module | Highlights |
|---|---|---|
| 00 | Command Centre | live clock and calendar, today's objectives, deadlines, weekly stats, journal, habits, projects, reminders, quick access; widgets can be toggled and reordered |
| 01 | Identity Core | profile, values, strengths and weaknesses, vision, animated life timeline |
| 02 | Mind Archive | TipTap rich-text journal, kinds (journal, reflection, gratitude, thought, lesson), mood, tags, private entries, calendar navigation, voice dictation where supported, monthly and yearly summaries |
| 03 | Secure Vault | in-browser AES-256-GCM encryption with a separate passphrase, auto-lock, reveal toggles, clipboard clearing, re-key, encrypted export, destroy |
| 04 | Mission Control | missions and objectives, drag-and-drop board, recurring tasks, priorities, habits, focus timer, calendar, progress |
| 05 | Project Laboratory | draggable project network, milestones, notes, links, resources, timeline |
| 06 | Knowledge Matrix | 3D knowledge graph (2D fallback), library with snippets, spaced-repetition flashcards |
| 07 | Financial Intelligence | manual income and expenses, budgets, savings goals, subscriptions, monthly reports and charts. No bank credentials. |
| 08 | Memory Universe | constellation of memories with photos, plus a cinematic timeline |
| 09 | Evolution System | evidence-based skill tree (levels change only when you record evidence), reading goal, improvement areas, wellness consistency |
| 10 | Idea Engine | pan and zoom canvas, linked idea nodes, boards, mind-map auto-arrange, promote to project |
| SY | Personalization | modes (NEXUS, Stealth, Focus, Hologram, Zen), accent colours, motion (off/subtle/full), low-performance mode, backgrounds, lighting, fonts, sound, assistant voice, timeouts, dashboard layout |
| SC | System & Security | status, audit log, sessions, password change, encrypted backup and restore, export, delete all |

### Navigation and shortcuts

`Ctrl/⌘+K` opens the command palette and assistant · `/` search · `Alt+0…9`, `Alt+-` jump to a module · `Alt+R` or Shift+right-click opens the radial menu · `Alt+F` full-screen focus mode · `Alt+L` lock · `Alt+V` voice · `Esc` close or exit.

### NEXUS Intelligence commands (examples)

`open today's journal` · `show my active projects` · `activate focus mode` · `create a new mission launch the garden by friday` · `show my weekly progress` · `remind me to stretch at 4pm` · `log expense 12.50 on lunch` · `log meditate` · `start focus 50 minutes on thesis` · `idea: solar bike lamp` · `system status` · `search robotics` · `help`.
The grammar lives in `web/src/lib/assistant/parse.ts`. Unrecognised input is reported honestly and offered as a search.

## Architecture

```
shared/schemas.ts      zod data contracts shared by server + client (single source of truth)
server/                Express 5 + node:sqlite
  db.ts                schema generated from shared schemas, additive migrations, secure_delete
  auth.ts              scrypt hashing, sessions, lock/unlock, rate limiting, CSRF
  routes/resources.ts  validated generic CRUD for every module, task recurrence, cascades
  routes/system.ts     singletons, search, image files, vault ciphertext API, backup/export/wipe
  cli/                 init, seed-demo, backup, restore, reset-password
web/src/               React 19, Tailwind v4 tokens, framer-motion, R3F/three, zustand
  lib/                 api, stores, assistant, vault crypto, stats, SRS, sound, speech
  components/          design system, charts, 3D core, background, shell, palette
  modules/             one file per module
tests/                 vitest: server security/data tests, assistant parser tests
```

See [docs/DATABASE.md](docs/DATABASE.md) for the database schema, [SECURITY.md](SECURITY.md) for the threat model and limitations, and [docs/BACKUP.md](docs/BACKUP.md) for backup and recovery.

## Tests

```bash
npm test          # vitest (server auth/CSRF/lockout/CSP/validation/vault/backup + assistant parser)
npm run typecheck
```

## Deployment

NEXUS binds to `127.0.0.1` by default. For access from other devices, put it behind an HTTPS reverse proxy (Caddy, nginx) on a private network or VPN such as Tailscale or WireGuard. Then set `NEXUS_SECURE_COOKIES=true` and `NEXUS_ALLOWED_ORIGINS=https://your-host`. Example Caddyfile:

```
nexus.example.lan {
  reverse_proxy 127.0.0.1:4317
}
```

Run it as a service, for example with systemd: `ExecStart=/usr/bin/npm start`, `WorkingDirectory=/opt/nexus`, `Environment=NODE_ENV=production`. Do not expose NEXUS directly to the public internet.

## Known limitations

See [SECURITY.md](SECURITY.md#limitations). In short:
- Module data other than the vault is stored unencrypted in SQLite. Use full-disk encryption.
- There is no multi-device sync.
- Voice recognition depends on the browser, and Chromium-based browsers use cloud transcription.
- The vault has not had an independent security review.
