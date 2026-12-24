# GeoAlert v2

Emergency alerts from official sources, normalised to CAP 1.2, with offline support.
No accounts, no cookies, no third-party analytics. Location stays in the browser.

## How it fits together

The web app fetches the feeds in its own server routes, so it runs without the Python backend or a database.

| URL | What it is |
|-----|------------|
| `/` | Live warnings, India first |
| `/map` | Map, layers, timeline, shareable view |
| `/crisis` | One plain HTML document under 100 KB |
| `/status` | Public, read-only feed health |
| `/privacy` | What is stored and contacted, with clear buttons |
| `/api/alerts` | Normalised alerts (`?region=india`) |
| `/v1/health` | Feed health as JSON |
| `/classic/` | Earth Pulse v1 |

Feeds: NDMA SACHET, IMD CAP RSS, USGS, US National Weather Service, NASA EONET, GDACS.

Safety rules live in `frontend/src/config/safety-invariants.ts`: official Extreme, Immediate and
evacuation warnings are never dropped, delayed or ranked below anything else.

## Run it

```bash
cd frontend
npm install
npm run dev          # http://localhost:3000
npm test             # unit tests
npm run build && npm run test:e2e   # browser tests; uses the live feeds
```

## Settings (all optional)

| Variable | Used by | Description |
|----------|---------|-------------|
| `GEOALERT_CONTACT` | web, backend | URL or email sent in the User-Agent to feed providers. NWS asks for one |
| `NEXT_PUBLIC_RL_EXPLORE` | web | `true` lets the on-device ranking model explore. Off by default |

Vercel: set the project root to `geoalert-v2/frontend`. `vercel.json` there places functions in Mumbai (`bom1`).

## Backend (optional)

FastAPI + PostGIS. The web app no longer calls it.

```bash
cd backend
cp .env.example .env
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
python -m pytest
```

Needs `DATABASE_URL`, `API_KEY`, `SECRET_KEY` and `CORS_ORIGINS`. Sync, admin, auth, source
classification and notification routes require the `X-API-Key` header.
