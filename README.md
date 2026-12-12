# PathClash — Every move matters.

PathClash is a strategy board game platform built around tactical wall-placement and path-racing mechanics, featuring a deterministic TypeScript + Python rule engine (2-player & 4-player), 5-level Web Worker AI with offline fallback, server-authoritative Django WSGI multiplayer with adaptive HTTP polling, Free-Entry Tournaments, Replay Studio with AI Match Analysis, Tactical Puzzles & Daily Challenges, Player Profiles, real database-driven Leaderboards, Advanced Board Customization Studio, and installable Progressive Web App (PWA) offline support.

## Current Status: Phases 1–5 Complete (Deployment-Ready)

- **Phase 1**: Monorepo architecture, pure TypeScript & Python rule engines with shared JSON parity fixtures, 5-level Web Worker AI, responsive 2D SVG board, **vs Computer**, **Local Multiplayer**, **Custom Game Studio** (`7×7`, `9×9`, `11×11`), **Interactive Tutorial**, and **Board Customization Studio** (7 themes + Dark/Light mode).
- **Phase 2**: Django + DRF WSGI backend (PythonAnywhere-ready, no WebSockets/Redis required), SQLite dev database with optional PostgreSQL support, user registration/login/guest accounts, **Quick Play** matchmaking, **Ranked Arena** with idempotent Elo ratings, **Play with Friends** private rooms (6-char codes + invite links + ready status), server-authoritative move validation & clocks, adaptive `state_version` HTTP polling, spectator mode, draw offers, resignation, rematches, persistent match history, and real online player counts.
- **Phase 3**: Player Profiles with SVG Elo charts & achievements, Replay Studio with AI Match Analysis (blocked during active ranked matches), 8 engine-validated Tactical Puzzles & Daily Challenges with streaks, and real database-driven Global/Weekly/Monthly Leaderboards.
- **Phase 4**: Complete Four-Player Arena (local with optional AI bots, online 4P rooms & matchmaking, parity fixtures), Free-Entry Single-Elimination & Round-Robin Tournaments, installable PWA with IndexedDB offline game recovery & true offline play, and Advanced Board Customization Studio.
- **Phase 5**:
  - **Super Admin Dashboard (`AdminDashboardPage` & `/api/admin/`)**: 8-tab Midnight Navy administrative console protected by strict server-side `IsAdminUser` RBAC with real database-driven metrics, user/guest moderation & suspension, active rooms/matches/queues & match termination, player reports & fair-play resolution, engine-validated puzzle creation, announcements, global Maintenance Mode (`503` gate with admin bypass), system health & 24h API latency/error summaries, seasons/achievements, and immutable `AdminAuditLog`.
  - **Missing Original Requirements Completed**: Password change (with DRF token rotation), single-use password reset flow, self-service account deletion, player reporting & blocking (enforced in rooms & matchmaking), Seasonal Rankings, privacy controls (`profile_public`, `allow_friend_requests`, `show_online_status`, `default_public_replays`), and global announcements/maintenance banners.
  - **LAN Multiplayer Fix**: Fixed `NameError: ALLOWED_ORIGIN_PATTERN` in `backend/apps/accounts/cors.py`, added dev-only RFC1918 LAN CORS/host opt-in (`PATHCLASH_ALLOW_LAN_HOSTS`, `PATHCLASH_ALLOW_LAN_CORS`), and dynamic dev API resolution in `frontend/src/services/api.ts` (zero hardcoded IPs).
  - **Performance & Deployment Readiness**: Vite `manualChunks` + `React.lazy` reduced initial JS bundle by **37.3%** (`646.63 kB` -> `405.20 kB`, 0 chunk warnings); added `frontend/vercel.json`, pinned `backend/requirements.txt`, `.github/workflows/ci.yml`, [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), and [docs/SECURITY.md](docs/SECURITY.md).

See [docs/PROGRESS.md](docs/PROGRESS.md), [docs/GAME_RULES.md](docs/GAME_RULES.md), [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md), and [docs/SECURITY.md](docs/SECURITY.md) for complete documentation.

## Monorepo Structure

```text
PATHCLASH/
├── frontend/                  # React 19 + TypeScript + Vite 6 + Tailwind v4 + Framer Motion + Zustand
│   ├── public/                # manifest.webmanifest, sw.js, icons/ (SVG, 192px & 512px PNG)
│   ├── playwright.config.ts   # E2E config managing Django (8000) & Vite (5179) local servers
│   └── src/
│       ├── game-engine/       # Pure TS 2P & 4P board graph, BFS pathfinding, rules & state transitions
│       ├── ai/                # 5-level AI + post-match tactical analyzer (analysis.ts)
│       ├── workers/           # Web Worker for non-blocking AI search
│       ├── components/        # GameBoard (SVG), PlayerCard, BrandLogo, AuthModal
│       ├── pages/             # Lobby, Match, OnlineMatch, RoomWaiting, Tournaments, ReplayStudio, Puzzles, Profile, Leaderboard, Tutorial, Settings
│       ├── stores/            # Zustand offline game, auth, online polling, PWA, and settings stores
│       ├── services/          # REST API client, IndexedDB (offlineDb.ts), AI client (with offline fallback), Web Audio + Howler sound manager
│       └── themes/            # 7 original board themes + pawn palettes & customization options
├── backend/                   # Django 5 + DRF WSGI backend (PythonAnywhere compatible)
│   ├── config/                # settings.py, drf_cfg.py, urls.py, wsgi.py
│   ├── apps/
│   │   ├── accounts/          # PlayerProfile, RatingHistory, Achievement, PlayerAchievement, Divisions, Profile & Leaderboard APIs
│   │   ├── games/             # Authoritative Python 2P/4P engine, safe WAL concurrency, GameRoom/Match/Move, clocks, Elo, Replay APIs
│   │   ├── matchmaking/       # Atomic Quick Play, Ranked Elo & 4-Player MatchmakingTicket queue
│   │   ├── puzzles/           # Engine-validated Puzzle, PuzzleAttempt, PlayerPuzzleStats, Daily Challenge & Streaks
│   │   └── tournaments/       # Free-entry Single-Elimination & Round-Robin Tournaments, Participants, Pairings & Progression
│   └── requirements.txt
├── shared/
│   └── game-rule-fixtures/    # Shared JSON fixtures (standard_rules.json, four_player_rules.json) verified by both TS and Python
├── tests/e2e/                 # Playwright E2E suite (Phases 1–4 desktop, mobile & true offline)
├── docs/                      # Rules (GAME_RULES.md) and progress checklist (PROGRESS.md)
└── docker-compose.yml
```

## Local Setup (macOS)

### 1. Backend (Django WSGI)
```bash
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver 8000
```
Health check: `http://localhost:8000/api/health/`

### 2. Frontend (Vite + React)
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

## Environment Configuration (Vercel + PythonAnywhere WSGI)

- **Frontend (Vercel)**: Set `VITE_API_BASE_URL` to your PythonAnywhere API URL (e.g. `https://<username>.pythonanywhere.com/api`). Defaults to `http://localhost:8000/api` locally.
- **Backend (PythonAnywhere WSGI)**: Point WSGI to `config.wsgi.application` (uses `config.drf_cfg`). Uses SQLite (`backend/db.sqlite3`) by default with automatic safe fallback if `WAL` is unsupported on networked filesystems (override via `PATHCLASH_SQLITE_JOURNAL_MODE=DELETE` or `WAL`), and supports PostgreSQL when configured in Django `DATABASES`. Channels, WebSockets, Redis, and Celery are completely optional.

## Automated Tests

```bash
# 1. TypeScript 2P & 4P engine, parity fixtures, 5-level AI, and post-match analyzer (Vitest: 13/13)
cd frontend && npm test -- --run

# 2. Frontend TypeScript check & production build
cd frontend && npm run build

# 3. Python authoritative 2P & 4P engine parity against shared JSON fixtures (2/2 suites)
cd backend/apps/games && python3 -m unittest test_engine_parity.py -v

# 4. Django Phase 2, Phase 3 & Phase 4 backend tests (15/15)
cd backend && ./.venv/bin/python manage.py test apps.games apps.puzzles apps.tournaments -v 2

# 5. Multi-process SQLite concurrency verification (moves, matchmaking & tournament joins across separate OS processes)
cd backend && ./.venv/bin/python apps/games/verify_concurrency.py

# 6. Playwright E2E suite (8/8: Phase 1–4 desktop, mobile 390×844, two-browser online/replay, puzzles, leaderboards, 4P+IndexedDB, tournaments & true offline PWA)
cd frontend && NODE_PATH="$(pwd)/node_modules" npx playwright test --config=playwright.config.ts
```
