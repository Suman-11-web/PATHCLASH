# PathClash — Development Progress Checklist

## Phase 1: Core Engine, AI & Playable 2D Interface — COMPLETED
- [x] Clean monorepo architecture (`frontend/`, `backend/`, `shared/`, `infrastructure/`, `tests/`, `docs/`)
- [x] Pure TypeScript game engine (`frontend/src/game-engine/`) independent of React
- [x] Graph-based wall representation between cells + BFS shortest-path & path-preservation validation
- [x] Complete 2-player rules (orthogonal, straight jump, diagonal side-step, wall overlap/crossing/bounds, win/resign/draw/timeout, undo, algebraic notation)
- [x] Authoritative Python game engine (`backend/apps/games/engine.py`)
- [x] Shared JSON rule parity fixtures (`shared/game-rule-fixtures/standard_rules.json`) verified by both Vitest & Python `unittest`
- [x] 5-level AI engine (`Beginner`, `Casual`, `Intermediate`, `Advanced` Minimax+Alpha-Beta, `Expert` Iterative Deepening + Transposition Table) running in a dedicated Web Worker
- [x] Original Midnight Navy design system (`#090D19`, `#111827`, `#1B2437`, `#8B5CF6`, `#22D3EE`, `#22C55E`, `#F8FAFC`) + Light mode + 7 board themes
- [x] Responsive SVG GameBoard (desktop hover grooves, mobile touch H/V wall controls + confirmation bar, Framer Motion pawn transitions, keyboard navigation, invalid-move shake & toast)
- [x] Playable modes: vs Computer, Local Multiplayer (auto-rotate, Fischer clocks, undo, rematch), Custom Game Studio (`7×7`/`9×9`/`11×11`), and Interactive 4-Lesson Tutorial

## Phase 2: Django WSGI Backend & Adaptive HTTP-Polling Multiplayer — COMPLETED
- [x] Django 5 + DRF WSGI backend (`backend/config/wsgi.py`, `backend/config/drf_cfg.py`) — works on standard PythonAnywhere WSGI without Channels/WebSockets/Redis
- [x] SQLite dev database with migrations for `accounts`, `games`, and `matchmaking`
- [x] User registration, login, logout, guest sessions, and `PlayerProfile` / `RatingHistory` models
- [x] Server-authoritative move validation (`engine.py`), transaction-safe concurrency (`select_for_update` + `state_version` + unique `(match, ply)`), and server-authoritative clocks with timeout detection
- [x] Adaptive HTTP polling (`?since_version=<v>` returning 64-byte `{ unchanged: true }` responses; 900ms opponent-turn / 2000ms own-turn / 1500ms spectator / instant `visibilitychange` resync)
- [x] Quick Play casual matchmaking & Ranked Arena Elo matchmaking (with guest restriction & idempotent Elo updates)
- [x] Play with Friends private rooms (6-character codes, `?join=CODE` invite links, ready toggle, auto-start)
- [x] Reconnection via `?match=<uuid>`, resignation, draw offer/accept/decline, rematch with seat swap, persistent match/move history, spectator mode, and real online player counts
- [x] DRF scoped rate limiting (`auth`, `moves`, `poll`, `matchmaking`), strict room/turn authorization, and explicit Vercel/localhost origin middleware

## Phase 3: Player Profiles, Replay Studio, AI Analysis, Puzzles & Leaderboards — COMPLETED
- [x] **Multi-Process SQLite Reliability**: SQLite WAL mode (`PRAGMA journal_mode=WAL`, `synchronous=NORMAL`, `busy_timeout=15000`), immediate write-lock upgrades (`acquire_sqlite_write_lock`), jittered retries (`run_with_sqlite_retry`), atomic conditional matchmaking claims, and `IntegrityError` handling on `GameMove` — verified across 4 independent OS worker processes (`verify_concurrency.py`)
- [x] **Player Profiles & Progression**: `GET /api/auth/players/<username>/`, Elo rating history SVG chart, W/L/D stats, personal best rating, rating divisions (`Bronze`, `Silver`, `Gold`, `Platinum`, `Diamond`, `Grandmaster`), performance breakdown by game mode (`ranked`, `quick`, `friend`), 7-achievement catalog (`Achievement`, `PlayerAchievement`) auto-awarded on match/puzzle milestones, and filterable match history
- [x] **Replay Studio**: `GET /api/games/matches/<uuid>/replay/` & `POST .../replay-privacy/`, deterministic replay from stored moves, timeline slider, first/prev/next/last controls, autoplay (`0.5×`, `1×`, `2×`), board rotation, shortest-path overlay, public vs. participants-only privacy controls, shareable `?replay=<id>` URLs, and strict `403` block on active ranked matches
- [x] **AI Match Analysis**: Pure TypeScript post-match engine (`frontend/src/ai/analysis.ts`) computing shortest paths for both players, pawn & wall move evaluations, move quality labels (`best`/`good`/`inaccuracy`/`mistake`/`blunder`), critical turning points, top 3 alternative legal moves, explainable recommendations, and per-player accuracy %
- [x] **Tactical Puzzles & Daily Challenges**: `backend/apps/puzzles/` (`Puzzle`, `PuzzleAttempt`, `PlayerPuzzleStats`) with 8 curated Beginner–Expert puzzles (`best_move`, `wall_tactics`, `multi_move` with auto-replies), every puzzle and solution strictly validated via `apps.games.engine.apply_move`, hints, solution explanations, puzzle rating, Daily Challenge streak tracking, and interactive desktop/mobile solver (`PuzzlesPage.tsx`)
- [x] **Leaderboards**: Real database-driven `GET /api/auth/leaderboard/?period=global|weekly|monthly&q=<search>` with rating divisions, period Elo deltas, player search, and zero fabricated players/activity (`LeaderboardPage.tsx`)
- [x] **Verified Test Suites (Phase 1 + Phase 2 + Phase 3)**:
  - Vitest (`engine.test.ts`, `ai.test.ts`, `analysis.test.ts`): **11/11 passed**
  - Python authoritative engine parity (`test_engine_parity.py`): **1/1 suite passed**
  - Django backend tests (`apps.games`, `apps.puzzles`): **10/10 passed (1.56s)**
  - Multi-process SQLite WAL concurrency (`verify_concurrency.py`, 4 OS processes): **Passed** (`1/4` concurrent moves accepted + `3` cleanly rejected `409`; `2/2` unique matches paired across 4 processes)
  - Frontend production build (`tsc -b && vite build`): **Passed (1.12s, 0 TS errors)**
  - Playwright E2E (Desktop vs Computer, Mobile 390×844 zero-overflow, Two-Browser online match + reconnect + Replay Studio & AI Analysis + privacy toggle, Tactical Puzzles solver + hint + engine validation, Leaderboards + Profile + Mobile 390×844 zero-overflow): **5/5 passed (15.7s)**

## Phase 4: Four-Player Arena, Tournaments & PWA — PENDING
- [ ] 4-player online rooms & UI panels
- [ ] Free-entry tournaments & brackets
- [ ] PWA manifest, service worker, offline caching & IndexedDB local match saves

## Phase 5: Admin Dashboard, Security Hardening & Deployment Docs — PENDING
- [ ] Admin moderation, audit logs, fair-play reports, system health & maintenance mode
- [ ] Full production security checklist and PythonAnywhere + Vercel deployment guide
