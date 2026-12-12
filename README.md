# PathClash — Every move matters.

PathClash is a strategy board game platform built around tactical wall-placement and path-racing mechanics, featuring a deterministic TypeScript + Python rule engine, 5-level Web Worker AI, server-authoritative Django WSGI multiplayer with adaptive HTTP polling, Replay Studio with AI Match Analysis, Tactical Puzzles & Daily Challenges, Player Profiles, and real database-driven Leaderboards.

## Current Status: Phase 1, Phase 2 & Phase 3 Complete

- **Phase 1**: Monorepo architecture, pure TypeScript & Python rule engines with shared JSON parity fixtures, 5-level Web Worker AI, responsive 2D SVG board, **vs Computer**, **Local Multiplayer**, **Custom Game Studio** (`7×7`, `9×9`, `11×11`), **Interactive Tutorial**, and **Board Customization Studio** (7 themes + Dark/Light mode).
- **Phase 2**: Django + DRF WSGI backend (PythonAnywhere-ready, no WebSockets/Redis required), SQLite dev database with optional PostgreSQL support, user registration/login/guest accounts, **Quick Play** matchmaking, **Ranked Arena** with idempotent Elo ratings, **Play with Friends** private rooms (6-char codes + invite links + ready status), server-authoritative move validation & clocks, adaptive `state_version` HTTP polling, spectator mode, draw offers, resignation, rematches, persistent match history, and real online player counts.
- **Phase 3**:
  - **Player Profiles**: Premium profile pages (`ProfilePage`), custom SVG Elo Rating History charts, W/L/D stats, personal best rating, rating divisions (`Bronze` through `Grandmaster`), performance breakdown by mode (`ranked`, `quick`, `friend`), 7-achievement progression system, and filterable match history with 1-click Replay Studio launch.
  - **Replay Studio & AI Match Analysis**: Deterministic move-by-move replay from stored moves, timeline slider, first/prev/next/last controls, autoplay (`0.5×`, `1×`, `2×`), board rotation, shortest-path overlay, privacy toggle (Public vs. Participants-only), shareable `?replay=<match_id>` URLs, and pure TypeScript AI post-match evaluation (shortest-path comparison, eval bar, move quality labels, critical turning points, top 3 alternative legal moves, and per-player accuracy — strictly blocked during active ranked matches).
  - **Tactical Puzzles & Daily Challenges**: 8 curated engine-validated puzzles across Beginner–Expert (`best_move`, `wall_tactics`, `multi_move` with auto-replies), hints, solution explanations, puzzle rating, Daily Challenge streak tracking, and automatic puzzle achievements.
  - **Leaderboards**: Real database-driven **Global**, **Weekly**, and **Monthly** rankings with rating divisions, period Elo deltas, and live player search (zero fabricated players or activity).
  - **Multi-Process SQLite Reliability**: SQLite WAL mode (`PRAGMA journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=15000`), immediate write-lock upgrades (`acquire_sqlite_write_lock`), jittered lock-contention retries (`run_with_sqlite_retry`), atomic conditional matchmaking claims, and unique `(match, ply)` move constraints verified across separate OS worker processes.

See [docs/PROGRESS.md](docs/PROGRESS.md) for the full Phase 1–5 roadmap and [docs/GAME_RULES.md](docs/GAME_RULES.md) for the formal rule specification.

## Monorepo Structure

```text
PATHCLASH/
├── frontend/                  # React 19 + TypeScript + Vite 6 + Tailwind v4 + Framer Motion + Zustand
│   ├── playwright.config.ts   # E2E config managing Django (8000) & Vite (5179) local servers
│   └── src/
│       ├── game-engine/       # Pure TS board graph, BFS pathfinding, rules & state transitions
│       ├── ai/                # 5-level AI + post-match tactical analyzer (analysis.ts)
│       ├── workers/           # Web Worker for non-blocking AI search
│       ├── components/        # GameBoard (SVG), PlayerCard, BrandLogo, AuthModal
│       ├── pages/             # Lobby, Match, OnlineMatch, RoomWaiting, ReplayStudio, Puzzles, Profile, Leaderboard, Tutorial, Settings
│       ├── stores/            # Zustand offline game, auth, online polling, and settings stores
│       ├── services/          # REST API client, Web Worker AI client, Web Audio + Howler sound manager
│       └── themes/            # 7 original board themes
├── backend/                   # Django 5 + DRF WSGI backend (PythonAnywhere compatible)
│   ├── config/                # settings.py, drf_cfg.py, urls.py, wsgi.py
│   ├── apps/
│   │   ├── accounts/          # PlayerProfile, RatingHistory, Achievement, PlayerAchievement, Divisions, Profile & Leaderboard APIs
│   │   ├── games/             # Authoritative Python engine, WAL concurrency, GameRoom/Match/Move, clocks, Elo, Replay APIs
│   │   ├── matchmaking/       # Atomic Quick Play & Ranked Elo MatchmakingTicket queue
│   │   └── puzzles/           # Engine-validated Puzzle, PuzzleAttempt, PlayerPuzzleStats, Daily Challenge & Streaks
│   └── requirements.txt
├── shared/
│   └── game-rule-fixtures/    # Shared JSON fixtures verified by both TS and Python
├── tests/e2e/                 # Playwright E2E suite (Phases 1, 2 & 3 desktop + mobile)
├── docs/                      # Rules and progress checklist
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
- **Backend (PythonAnywhere WSGI)**: Point WSGI to `config.wsgi.application` (uses `config.drf_cfg`). Uses SQLite (`backend/db.sqlite3`) in WAL mode by default; supports PostgreSQL when configured in Django `DATABASES`. Channels, WebSockets, and Redis are completely optional.

## Automated Tests

```bash
# 1. TypeScript engine, parity fixtures, 5-level AI, and post-match analyzer (Vitest: 11/11)
cd frontend && npm test -- --run

# 2. Frontend TypeScript check & production build
cd frontend && npm run build

# 3. Python authoritative engine parity against shared JSON fixtures
cd backend/apps/games && python3 -m unittest test_engine_parity.py -v

# 4. Django Phase 2 & Phase 3 backend tests (10/10)
cd backend && ./.venv/bin/python manage.py test apps.games apps.puzzles -v 2

# 5. Multi-process SQLite WAL concurrency verification (4 independent OS worker processes)
cd backend && ./.venv/bin/python apps/games/verify_concurrency.py

# 6. Playwright E2E suite (5/5: Phase 1 desktop/mobile + Phase 2 two-browser online play + Phase 3 Replay Studio, AI Analysis, Puzzles, Leaderboards & Profiles)
cd frontend && NODE_PATH="$(pwd)/node_modules" npx playwright test --config=playwright.config.ts
```
