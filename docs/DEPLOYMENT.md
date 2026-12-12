# PathClash — Production & Local Network Deployment Guide

PathClash is architected for production hosting on **Vercel** (React/Vite SPA + PWA) and **PythonAnywhere WSGI** (Django + Django REST Framework), with zero mandatory Redis, WebSockets, Channels, Celery, or Docker dependencies.

## 1. Environment Configuration Reference

Never commit real environment files, signing keys, or database credentials to version control. Configure these environment variables in your hosting dashboard (PythonAnywhere WSGI / Vercel Project Settings).

### Backend (`backend/` — PythonAnywhere WSGI or local shell)

| Variable | Production Value | Development Default | Purpose |
| :--- | :--- | :--- | :--- |
| `PATHCLASH_DEBUG` | `false` | `true` | Enables/disables Django debug mode. When `false`, Django refuses to boot unless a strong signing key is provided. |
| `PATHCLASH_SECRET_KEY` | 64-char random URL-safe string | dev-only fallback | Cryptographic signing key generated via Python's `secrets.token_urlsafe(50)`. |
| `PATHCLASH_ALLOWED_HOSTS` | `yourusername.pythonanywhere.com` | `localhost,127.0.0.1` | Comma-separated production hostnames. |
| `PATHCLASH_CORS_ALLOWED_ORIGINS` | `https://your-site.vercel.app` | empty | Comma-separated exact HTTPS frontend origins. |
| `PATHCLASH_ALLOW_VERCEL_ORIGINS` | `true` or `false` | `true` | Allows `https://*.vercel.app` origins when `true`; set `false` to restrict strictly to `PATHCLASH_CORS_ALLOWED_ORIGINS`. |
| `PATHCLASH_ALLOW_LAN_HOSTS` | `false` | `false` | **Dev-only** flag allowing LAN host headers when `PATHCLASH_DEBUG` is `true`. Ignored in production. |
| `PATHCLASH_ALLOW_LAN_CORS` | `false` | `false` | **Dev-only** flag allowing RFC1918 private LAN origins (`10.x`, `192.168.x`, `172.16-31.x`) when `PATHCLASH_DEBUG` is `true`. Ignored in production. |
| `PATHCLASH_DB_ENGINE` | `sqlite` or `postgresql` | `sqlite` | Database backend selector. |
| `PATHCLASH_SQLITE_PATH` | `/home/yourusername/PATHCLASH/backend/db.sqlite3` | `backend/db.sqlite3` | Explicit SQLite database file path. |
| `PATHCLASH_SQLITE_JOURNAL_MODE` | `DELETE` (PythonAnywhere) or `WAL` (local/VPS) | `WAL` | SQLite journal mode. Multi-process concurrency is verified under both `WAL` and `DELETE`. |
| `PATHCLASH_PG_NAME` | `pathclash_prod` | `pathclash` | PostgreSQL database name (used only when `PATHCLASH_DB_ENGINE` is `postgresql`). |
| `PATHCLASH_PG_USER` | `pathclash_user` | `postgres` | PostgreSQL username. |
| `PATHCLASH_PG_PASSWORD` | Strong DB password | empty | PostgreSQL password. |
| `PATHCLASH_PG_HOST` | `db.example.com` | `127.0.0.1` | PostgreSQL hostname. |
| `PATHCLASH_PG_PORT` | `5432` | `5432` | PostgreSQL port. |
| `PATHCLASH_SSL_REDIRECT` | `true` | `false` | Redirects HTTP to HTTPS when `PATHCLASH_DEBUG` is `false`. |

### Frontend (`frontend/` — Vercel Project Settings)

| Variable | Production Value | Development Default | Purpose |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | `https://yourusername.pythonanywhere.com/api` | Dynamic (`http://<window.location.hostname>:8000/api`) | Production Django API base URL. Leave unset locally so localhost and LAN phones resolve automatically. |

## 2. Backend Deployment on PythonAnywhere (WSGI)

1. **Clone repository and install pinned dependencies** (Python 3.11+):
   ```bash
   cd ~
   git clone <your-repo-url> PATHCLASH
   cd ~/PATHCLASH/backend
   python3.11 -m venv .venv
   source .venv/bin/activate
   pip install --upgrade pip
   pip install -r requirements.txt
   ```
2. **Configure PythonAnywhere WSGI file** (`/var/www/yourusername_pythonanywhere_com_wsgi.py`):
   - Add `/home/yourusername/PATHCLASH/backend` to `sys.path`.
   - Set `DJANGO_SETTINGS_MODULE` to `config.settings` and load your production environment variables (`PATHCLASH_DEBUG`, `PATHCLASH_SECRET_KEY`, `PATHCLASH_ALLOWED_HOSTS`, `PATHCLASH_CORS_ALLOWED_ORIGINS`, `PATHCLASH_SQLITE_JOURNAL_MODE`).
   - Export `application = get_wsgi_application()`.
3. **Run migrations, collect static files, and create Super Admin**:
   ```bash
   cd ~/PATHCLASH/backend
   source .venv/bin/activate
   python manage.py migrate
   python manage.py collectstatic --noinput
   python manage.py createsuperuser
   ```
4. **Configure PythonAnywhere Web Tab**:
   - **Virtualenv**: `/home/yourusername/PATHCLASH/backend/.venv`
   - **Static files**: URL `/static/` -> Directory `/home/yourusername/PATHCLASH/backend/staticfiles`
   - **Force HTTPS**: Enabled
   - Click **Reload**.

## 3. Frontend Deployment on Vercel

1. Import the repository in Vercel and set **Root Directory** to `frontend`.
2. Build settings (configured in `frontend/vercel.json`):
   - **Framework Preset**: Vite
   - **Build Command**: `npm run build`
   - **Output Directory**: `dist`
3. Set `VITE_API_BASE_URL` in Vercel Environment Variables to your PythonAnywhere API base URL (`https://yourusername.pythonanywhere.com/api`).
4. `frontend/vercel.json` automatically configures:
   - SPA fallback rewrite (`/(.*) -> /index.html`)
   - Content Security Policy (CSP), `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy`
   - `Cache-Control: no-cache` on `/sw.js` and `/manifest.webmanifest`
   - `Cache-Control: public, max-age=31536000, immutable` on `/assets/*`

## 4. Local Network (LAN) Multiplayer Testing (MacBook + Phone)

PathClash supports zero-hardcoding LAN testing between your MacBook and mobile devices on the same Wi-Fi network:

1. **Start Django backend bound to `0.0.0.0`** (with dev-only LAN flags enabled):
   ```bash
   cd /Users/suman/PATHCLASH/backend
   PATHCLASH_DEBUG=true PATHCLASH_ALLOW_LAN_HOSTS=true PATHCLASH_ALLOW_LAN_CORS=true ./.venv/bin/python manage.py runserver 0.0.0.0:8000
   ```
2. **Start Vite frontend bound to `0.0.0.0`**:
   ```bash
   cd /Users/suman/PATHCLASH/frontend
   npm run dev -- --host 0.0.0.0 --port 5173
   ```
3. **Connect from your phone**:
   - Open `http://<your-macbook-lan-ip>:5173` in your phone's browser.
   - `frontend/src/services/api.ts` dynamically resolves `http://${window.location.hostname}:8000/api` in Vite dev mode, and `backend/apps/accounts/cors.py` allows RFC1918 LAN origins only when `DEBUG=True` and `PATHCLASH_ALLOW_LAN_CORS=true`.
   - No LAN IP is hardcoded into production code or `frontend/vercel.json`.

## 5. Database Backup, Recovery & Rollback

### Online SQLite Backup
```bash
cd ~/PATHCLASH/backend
mkdir -p backups
sqlite3 db.sqlite3 ".backup 'backups/pathclash_$(date +%Y%m%d_%H%M%S).sqlite3'"
```

### Restore SQLite Backup
1. Enable **Maintenance Mode** in the Super Admin Dashboard (`/api/admin/config/`).
2. Restore the verified backup:
   ```bash
   cp backups/pathclash_YYYYMMDD_HHMMSS.sqlite3 db.sqlite3
   ```
3. Reload the PythonAnywhere web app and disable Maintenance Mode.

### Application Rollback
- **Frontend (Vercel)**: Vercel Dashboard -> Deployments -> select the previous green deployment -> **Promote to Production**.
- **Backend (PythonAnywhere)**:
  ```bash
  cd ~/PATHCLASH
  git checkout <previous-verified-commit>
  cd backend && source .venv/bin/activate
  pip install -r requirements.txt
  python manage.py collectstatic --noinput
  ```
  Then click **Reload** in the PythonAnywhere Web Tab.

## 6. Post-Deployment Smoke Test Checklist

1. `GET https://<api-host>/api/health/` -> returns `200 OK` with `{"status": "ok"}`.
2. `GET https://<api-host>/api/auth/public-status/` -> returns `200 OK` with `X-Content-Type-Options: nosniff` and `Referrer-Policy`.
3. `GET https://<api-host>/api/admin/overview/` (unauthenticated) -> returns `401 Unauthorized`.
4. Open `https://<frontend-host>/` -> verify Midnight Navy lobby loads with zero console or CORS errors.
5. Sign in as Super Admin -> verify the **Super Admin** nav item appears and `/api/admin/overview/` renders real database metrics.
6. Create a Private Room in browser 1, join from browser 2, play 2 moves, reload browser 1 -> verify state sync and reconnection.
7. Verify `/manifest.webmanifest` and `/sw.js` return `200 OK` and offline vs-Computer mode works when toggling network offline.
