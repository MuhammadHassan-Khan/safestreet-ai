# SafeStreets AI — Architecture

## Overview

SafeStreets AI is a monorepo consisting of a **FastAPI backend** and a **Next.js (App Router) frontend**. The system provides AI-powered street safety reporting with a deterministic multi-agent workflow, privacy-preserving public views, and human-supervised alert approval.

## Tech Stack

### Backend

- **Framework**: FastAPI (Python 3.12)
- **ORM**: SQLAlchemy 2.x with Pydantic 2.x data models
- **Database**: SQLite by default; PostgreSQL/PostGIS via `DATABASE_URL` env switch
- **Spatial**: Indexed bounding-box SQL + Python haversine for coordinate calculations (identical behavior on both DB types)
- **Auth**: PBKDF2 password hashing, PyJWT HS256 bearer tokens
- **WebSocket**: `/ws/agents` and `/ws/incidents` for realtime event streaming during workflow execution
- **CORS**: Configured for `localhost:3000` origins
- **Demo Mode**: Default `true`; seeds 16 synthetic Karachi incidents (`is_synthetic=true`, `source=demo`) and runs the real agent workflow on each at startup
- **Optional LLM**: OpenAI-compatible chat completions only when `OPENAI_API_KEY` is set and `DEMO_MODE=false`; classification degrades to `rules-degraded` on provider failure
- **Image upload**: JPEG/PNG/WebP magic-byte checked, max 5 MB (`MAX_UPLOAD_BYTES`)
- **Test runner**: pytest-asyncio, 125 tests verified passing

### Frontend

- **Framework**: Next.js 15.5.31, App Router, TypeScript
- **UI**: Tailwind CSS 3.4.19, shadcn-style primitives, lucide-react icons
- **Map**: react-leaflet 5.0.0 + Leaflet 1.9.4 (loaded via `dynamic(..., {ssr:false})`)
- **Charts**: Recharts 3.11.3
- **Motion**: Framer Motion 12.43.0
- **Forms**: react-hook-form + Zod 3.25.76 + @hookform/resolvers 3.10.0
- **State**: React 19.1.1
- **Skeletons/lucide**: 0.468.0

## Data Flow

1. **Report submission** (`POST /api/incidents`): Multipart form with category, description, lat/lng, area, image
2. **Synchronous workflow**: The orchestrator invokes 9 agents one after another; each step is persisted
3. **Agent outcomes**: Classification, geospatial, risk assessment, verification, safety compliance, notification
4. **Public view**: Coarsened grid coordinates (`PUBLIC_LOCATION_STEP=0.005` general, `0.01` sensitive categories); omit reporter contact, exact coords, evidence paths
5. **Staff view**: Full detail including exact coordinates and private fields (staff-authenticated only)
6. **WebSocket**: Emits `incident.*` and `agent.*` events during workflow; frontend subscribes and reloads affected data
7. **Public alerts**: Notification agent creates draft after safety checks; stored as `pending`; requires reviewer/admin approval before delivery
8. **Audit trail**: Every sensitive action (status change, verification, assignment, alert approve/reject, auth event, agent execution) is persisted and visible in the admin UI

## Privacy & Safety Rules (backend-enforced)

- Synthetic demo data never disguised as real (`is_synthetic=true`, `source=demo`, labelled "Demo data" everywhere)
- Public APIs return coordinates snapped to coarse grid; exact lat/lng only to signed-in staff
- Reporter contact details never shown publicly
- No automatic emergency services contact
- Public alerts require human approval; rejections require a written reason

## Deployment Notes

- No Docker/Kubernetes required for hackathon; Windows-local development
- Backend: `uvicorn app.main:app --host 127.0.0.1 --port 8000`
- Frontend: `next dev -p 3000` or `next start -p 3000` after `npm run build`
- Environment variables: `.env.example` at repo root + `backend/.env`
- CORS allows `localhost:3000` origins only
- Health check: `GET /api/health` returns status, demo_mode, database dialect, llm_enabled