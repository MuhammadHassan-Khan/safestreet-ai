# SafeStreets AI — Testing

## Test Suite

- **Framework**: pytest 8.x + pytest-asyncio 0.23+
- **Location**: `backend/tests/`
- **Total tests**: 125 (verified passing, ~21s runtime)
- **Configuration**: `backend/pytest.ini` sets `pythonpath=.`, `asyncio_mode=auto`, quiet `-q` output

## Test Files

| File | Purpose |
|------|---------|
| `test_auth.py` | Authentication: PBKDF2 hashing, JWT HS256 token creation, demo-accounts endpoint (demo-mode only) |
| `test_incidents.py` | Incident CRUD, status transitions, geo helpers, workflow trigger, image handling, public/private view split |
| `test_agents.py` | Agent roster, activity feed, workflow executions, workflow detail with executions/logs |
| `test_dashboard.py` | Dashboard KPIs, safety index, map coarsening, analytics helpers |
| `test_agents.py` | Agent roster/activity/executions/workflows (note `WorkflowDetail` field `id`) |
| `test_admin_alerts.py` | Notification approval/rejection, audit logs, users, demo-accounts |
| `test_runner.py` | Workflow runner integration, agent execution timing, retry/backoff behavior |

## Test Conventions

- **Environment**: Tests set env vars at the top of `conftest.py` before importing `app.main`:
  - `DATABASE_URL` → temp SQLite path
  - `UPLOAD_DIR` → temp directory
  - `DEMO_MODE=true`
  - `JWT_SECRET=test-jwt-secret-dev`
  - `RATE_LIMIT_PER_MINUTE=1000`
  - `AGENT_RETRY_BACKOFF_SECONDS=0.01`
  - `AGENT_TIMEOUT_SECONDS=10`
- **DB isolation**: Each test function gets a fresh in-memory or file-based SQLite; `safestreets.db` is the production seed
- **Demo data**: Tests include 16 synthetic `is_synthetic=true` incidents labelled `source=demo`; every view explicitly labels these as "Demo data"
- **Privacy checks**: Tests verify that public views omit `reporter_contact`, exact lat/lng, and `assigned_to`; staff views include them
- **Status transitions**: All `STATUS_TRANSITIONS` are tested (submitted → under_review → approved → in_progress → resolved; rejected requires reason)
- **Guardrails**: Tests confirm no fabricated image evidence, no auto-emergency-contact, deterministic rule-based classification degrades gracefully

## Running Tests

```powershell
cd backend
# Ensure venv is active
.\.venv\Scripts\activate
pytest  # 125 tests, ~21s, 7 warnings (Starlette HTTP_422 deprecation + httpx deprecation)
```

## Adding New Tests

1. Add a new `.py` file in `backend/tests/`
2. Import `app.main` after setting env vars (via `conftest.py`)
3. Write test functions following the conventions above
4. Run `pytest` to verify no regressions

## Known Warnings (benign)

- `DeprecationWarning` from Starlette `HTTP_422_UNPROCESSABLE_ENTITY`
- `DeprecationWarning` from httpx
- Both are filtered out in `pytest.ini` with `ignore::DeprecationWarning`