# PathClash — Security Audit & Defensive Posture

This document summarizes the Phase 5 defensive security review of PathClash across the Django WSGI backend, React/Vite frontend, PWA service worker, and deployment configurations.

---

## 1. Security Controls & Hardening Applied

### Authentication, Sessions & Account Lifecycle
- **Token-based DRF Authentication**: Passwords are stored using Django's PBKDF2 password hashers with `AUTH_PASSWORD_VALIDATORS` enforced on registration, password change, and password reset.
- **Credential Rotation**: `POST /api/auth/change-password/` and `POST /api/auth/password-reset/confirm/` immediately delete the user's existing DRF auth token and issue a fresh token, invalidating stolen or stale sessions.
- **Password Reset Tokens**: Single-use, cryptographically random tokens (`secrets.token_urlsafe(32)`) stored with a 30-minute expiration (`PasswordResetToken`), never leaked on invalid usernames.
- **Account Deletion**: `DELETE /api/auth/account/` requires the current password (for registered accounts) or explicit confirmation (for guests), purges personal auth credentials/tokens, and anonymizes historical match participation cleanly.
- **Guest Account Guardrails**: Guest sessions are created strictly on demand (`POST /api/auth/guest/`), cannot enter ranked matchmaking, and can be moderated or suspended by administrators.

### Authorization & Super Admin RBAC
- **Strict Server-Side Admin Permissions**: Every endpoint under `/api/admin/` inherits `AdminBaseView` with `permission_classes = [permissions.IsAuthenticated, permissions.IsAdminUser]`.
  - Unauthenticated requests return `401 Unauthorized`.
  - Authenticated regular or guest players return `403 Forbidden`.
- **Frontend UI Gating**: The **Super Admin** navigation entry is rendered only when `profile.is_staff || profile.is_superuser`; direct API calls remain strictly enforced server-side.
- **Immutable Audit Trail**: Every administrative write action (user suspension/moderation, match termination, report resolution, announcement publish, maintenance toggle, puzzle creation, tournament closure) is recorded in `AdminAuditLog` with actor, action, target, and timestamp.
- **Engine-Validated Admin Puzzles**: Admin-created tactical puzzles are validated server-side against `apply_move` in the authoritative Python game engine before being saved.

### CORS, Host Headers & Transport Security
- **Fixed CORS Middleware (`backend/apps/accounts/cors.py`)**: Resolved `NameError: name 'ALLOWED_ORIGIN_PATTERN' is not defined` by defining explicit compiled regex patterns (`ALLOWED_ORIGIN_PATTERN`, `LOCAL_ORIGIN_PATTERN`, `VERCEL_ORIGIN_PATTERN`, `LAN_ORIGIN_PATTERN`) and `is_origin_allowed(origin)`.
- **Strict Production Isolation**:
  - `PATHCLASH_ALLOW_LAN_HOSTS` and `PATHCLASH_ALLOW_LAN_CORS` are honored **only** when `DEBUG=True`.
  - When `DEBUG=False`, Django refuses to boot if `PATHCLASH_SECRET_KEY` is left at the development default.
  - Production enables `SECURE_SSL_REDIRECT`, `SESSION_COOKIE_SECURE`, `CSRF_COOKIE_SECURE`, `SECURE_HSTS_SECONDS=31536000`, `SECURE_HSTS_INCLUDE_SUBDOMAINS`, `SECURE_HSTS_PRELOAD`, and `X_FRAME_OPTIONS="DENY"`.
- **Response Security Headers**:
  - Backend middleware sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, and `Permissions-Policy: camera=(), microphone=(), geolocation=()`.
  - `frontend/vercel.json` sets Content Security Policy (`CSP`), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`.

### Gameplay Integrity, Fair Play & Privacy
- **Server-Authoritative Moves & Concurrency**: Every online move is validated by the Python engine inside `transaction.atomic()` with `select_for_update()` and optimistic version checks (`expected_version`). Invalid or out-of-turn moves return `400`, and stale/concurrent moves return `409`.
- **Rate Limiting (DRF Throttling)**: Scoped throttles protect `auth`, `moves`, `matchmaking`, `poll`, `reports`, and `admin` endpoints.
- **Anti-Harassment & Moderation**: Players can block (`PlayerBlock`) and report (`PlayerReport`) opponents; blocked users are prevented from joining each other's private rooms or pairing in matchmaking queues, and suspended accounts (`is_suspended=True`) are blocked from creating/joining rooms or queues.
- **Privacy Controls**: Users control `profile_public`, `allow_friend_requests`, `show_online_status`, and `default_public_replays`. Private profiles hide personal match history from non-owners, and private replays reject unauthorized viewers (`403`).
- **AI Analysis Guardrail**: AI tactical analysis is disabled for active ranked matches and available only for completed replays or offline games.

### PWA & Service Worker Caching Safety
- `frontend/public/sw.js` caches only static app shell assets (`GET` same-origin static files) and explicitly bypasses `/api/` routes and non-GET requests so authenticated user payloads, tokens, or private replays are never stored in the browser Cache Storage.

---

## 2. Dependency Vulnerability Audit (`npm audit`)

Verified on `2026-12-12` in `/Users/suman/PATHCLASH/frontend`:

- **Production dependencies (`npm audit --omit=dev`)**:
  - **0 vulnerabilities** (`0 critical`, `0 high`, `0 moderate`, `0 low`, `0 info`).
  - Zero known CVEs in the production bundle deployed to Vercel.
- **Full dependency tree (`npm audit`, including dev/test tooling)**:
  - `3` dev-only advisories (`1 moderate`, `2 critical`) confined to local build/test tooling (`devDependencies`), not bundled into `dist/`.
  - Recommendation: Keep `devDependencies` updated via Dependabot/CI on regular maintenance cycles.

---

## 3. Verified Security Tests
- **Django Unit & Integration Tests (`apps/accounts/tests.py`)**:
  - Verifies CORS origin allowlist (explicit prod origins, Vercel, dev-only LAN, and rejection of untrusted origins).
  - Verifies Super Admin RBAC (`401` anonymous, `403` non-admin, `200` superuser) and audit log recording.
  - Verifies password change with token rotation, password reset flow, account deletion, player blocking/reporting, privacy enforcement, and maintenance mode `503` gating with admin bypass.
- **Playwright E2E Security Test (Test 10)**:
  - Verifies live `401`/`403` enforcement on `/api/admin/overview/`, `X-Content-Type-Options: nosniff` and `Referrer-Policy` headers on `/api/auth/public-status/`, and hidden Super Admin navigation for non-admin sessions.
