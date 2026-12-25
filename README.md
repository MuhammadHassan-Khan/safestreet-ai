# SafeStreets AI

Hackathon prototype: AI-powered street safety reporting and incident response platform.

## Quick Start

### Prerequisites

- Node.js v20+ (v24.21.0 used in development)
- Python 3.12+ (3.12.10 used in development)

### Run the Backend

```powershell
cd backend
# Create virtual environment (if not already)
python -m venv .venv
.\.venv\Scripts\activate
pip install -r requirements.txt
# Backend will use SQLite by default; set DATABASE_URL for PostgreSQL
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
```

### Run the Frontend

```powershell
cd frontend
npm install          # or: npm ci
npm run dev          # starts at http://localhost:3000
# Or to build first:
npm run build
npm run start
```

### Default Demo Mode

- Demo Mode is **ON** by default (`DEMO_MODE=true`)
- No external API keys required
- 16 synthetic Karachi incidents are seeded at startup
- Test accounts (shown on /login when Demo Mode is enabled):

| Role | Email | Password |
|------|-------|----------|
| Admin | admin@safestreets.pk | Admin@123 |
| Reviewer | reviewer@safestreets.pk | Reviewer@123 |
| Citizen | citizen@safestreets.pk | Citizen@123 |

### Run the Test Suite

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest  # 125 tests, ~21s
```

## Features

- **Multi-agent workflow**: Orchestrator + 9 specialist agents (classification, geospatial, image analysis, verification, risk, safety compliance, emergency escalation, notification)
- **Privacy-first**: Public views coarsen coordinates; exact lat/lng and reporter contact only visible to staff
- **Human-in-the-loop**: Public alert drafts require reviewer/admin approval; rejections require a written reason
- **Deterministic guardrails**: Rules-based classification and risk scoring outside LLM control; LLM optional via OpenAI-compatible provider
- **WebSocket realtime**: `/ws/agents` and `/ws/incidents` streams events during workflow execution
- **Responsive UI**: Next.js App Router, TypeScript, Tailwind CSS, shadcn-style primitives, Leaflet map, Recharts, Framer Motion

## Pages

| Path | Description |
|------|-------------|
| `/` | Dashboard: KPI cards, live incident map, AI Safety Insights, recent reports, agent activity |
| `/report` | Report an Incident: category cards, description, Leaflet pin picker, geolocation, image upload |
| `/map` | Live Incident Map: risk summary chips, filters, marker list, selected-card overlay |
| `/incidents` | Incident list with search/filter/pagination; detail pages at `/incidents/[id]` |
| `/agents` | Agent Activity Monitor: live event stream, agent roster, workflow runs detail |
| `/analytics` | Safety Analytics: trends, status donut, category/zone/risk distribution, verification status, insights |
| `/alerts` | Pending/approved/rejected public alerts; admin/create notification panel |
| `/admin` | Review workspace: pending queue, audit trail, users & roles table |
| `/settings` | Profile, system health, demo accounts, safety & privacy policies |
| `/login` | Auth: stdlib PBKDF2 hashing, PyJWT HS256 tokens; demo quick-login cards |

## Architecture

- **Monorepo**: `backend/` (FastAPI + SQLAlchemy/Pydantic) + `frontend/` (Next.js + TypeScript + Tailwind)
- **Database**: SQLite by default; PostgreSQL/PostGIS via `DATABASE_URL` env switch (identical SQL + haversine Python fallback)
- **Spatial queries**: Indexed bounding-box SQL + Python haversine for both PostgreSQL and SQLite parity
- **Auth**: PBKDF2 password hashing, PyJWT HS256 tokens; WS auth via `?token=` param
- **Demo Mode default true**: Seeds 16 labelled synthetic Karachi incidents; runs real agent workflow on each at startup

## Safety Rules (enforced by backend, not LLM)

- Never claim demo data is real (`is_synthetic=true`, `source=demo`)
- Never fabricate image evidence
- Deterministic guardrails outside LLM control
- Never expose reporter PII or exact coordinates publicly
- No auto-contact of emergency services

## Project Structure

```
safestreets-ai/
├── backend/           # FastAPI backend
│   ├── app/           # Source code
│   ├── tests/         # 125 automated tests
│   ├── safestreets.db # SQLite (demo mode)
│   └── uploads/       # Uploaded evidence images
├── frontend/          # Next.js frontend
│   ├── app/           # Pages and React components
│   ├── components/    # UI primitives (shadcn-style)
│   ├── lib/           # API, auth, constants, format, hooks
│   ├── types/         # TypeScript interfaces
│   └── config/        # Next.js config
├── docs/              # Documentation (to be completed)
├── .env.example       # Environment variables template
├── .gitignore         # Git ignore rules
└── README.md          # This file
```

## Hackathon Status

- **Backend tests**: 125 passing (pytest, ~21s)
- **Frontend build**: successful (`npm run build`)
- **Local runtime**: both backend and frontend running
- **Definition of Done**: 22 of 23 checklist items satisfied; missing docs files only

## Learn More

- Backend: `E:\Downloads\plan.md` (source requirements)
- Frontend: `frontend/` source files
- Demo script: `docs/demo-script.md` (planned)