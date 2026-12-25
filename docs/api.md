# SafeStreets AI — API Reference

## Base URL

- **Production**: To be configured
- **Development**: `http://localhost:8000/api/`

## Authentication

| Method | Endpoint | Description |
|--------|----------|-------------|
| `POST` | `/api/auth/login` | Login with email/password; returns JWT token |
| `POST` | `/api/auth/register` | Register a new citizen account |
| `GET` | `/api/auth/me` | Get current user info (requires bearer token) |
| `GET` | `/api/auth/demo-accounts` | **Demo mode only**: lists seeded demo accounts |

- **WS auth**: Append `?token=<jwt>` to connection URL (`/ws/agents?token=...` or `/ws/incidents?token=...`)
- **Anonymous WS**: Allowed only when `DEMO_MODE=true`; otherwise server closes with code `4401`

## Incidents

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/api/incidents` | Any (anonymous ok) | Submit report; returns 201 with full detail incl. `tracking_id`, `workflow_id` |
| `GET` | `/api/incidents` | Any | List with filters: `status`, `category`, `risk_level`, `source`, `synthetic`, `search`, `page`, `page_size` |
| `GET` | `/api/incidents/{incident_id}` | Any | Get incident detail (public view omits PII; staff gets exact coords & private fields) |
| `GET` | `/api/incidents/{incident_id}/image` | Bearer token | Fetch evidence image blob (signed URL via `fetchEvidenceObjectUrl` on frontend) |
| `PATCH` | `/api/incidents/{incident_id}/status` | Staff | Change status; valid transitions in `STATUS_TRANSITIONS`; rejection requires reason |
| `POST` | `/api/incidents/{incident_id}/verify` | Staff | Record human verification with status + rationale |
| `POST` | `/api/incidents/{incident_id}/assign` | Staff | Assign to reviewer/admin user ID |
| `GET` | `/api/incidents/{incident_id}/history` | Any | Timeline events for this incident |

## Dashboard

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/dashboard` | KPI cards: total reports, community safety index, avg resolution time, demo data share |
| `GET` | `/api/map/incidents` | Incidents for map layer; `include_synthetic=true` flag |
| `GET` | `/api/analytics/overview` | Overview stats for analytics page |
| `GET` | `/api/analytics/trends?days=14` | Reporting trends series (7/14/30 day ranges) |

## Agents

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/agents` | Any | Agent roster: state, role, total_runs, failed_runs, last_run_at |
| `GET` | `/api/agents/activity?limit=10` | Any | Recent agent activity feed |
| `GET` | `/api/agents/workflows?limit=20` | Any | Recent workflow runs with summaries |
| `GET` | `/api/agents/workflows/{workflow_id}` | Any | Workflow detail: summary, executions, logs |
| `GET` | `/api/agents/activity?limit=40` | Any | Full history (admin/agents page) |

## Notifications (Alerts)

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `GET` | `/api/notifications` | Any | List notifications; filter by `kind`, `approval_state`, `incident_id`, `limit` |
| `POST` | `/api/notifications` | Admin only | Create internal notification or public alert draft (always starts `pending`) |
| `POST` | `/api/notifications/{notification_id}/approve` | Staff | Approve public alert; delivers in-app, records in audit log |
| `POST` | `/api/notifications/{notification_id}/reject` | Staff | Reject public alert; requires written reason; never published |

## Health

| Method | Endpoint | Description |
|--------|----------|-------------|
| `GET` | `/api/health` | `{status, app, demo_mode, database, llm_enabled, version}` |

## Error Format

All endpoints return JSON; validation errors use FastAPI `JSONResponse` with a list of `{"loc": [...], "msg": "...", "type": "..."}` fields. The frontend normalizes these into user-friendly messages.

## WebSocket Events

### `/ws/agents`

| Type | Payload |
|------|---------|
| `agent.started` | `{agent_id, agent_name, incident_id, workflow_id, timestamp}` |
| `agent.completed` | `{agent_id, agent_name, incident_id, workflow_id, status, duration_ms, result_summary, timestamp}` |
| `agent.failed` | `{agent_id, agent_name, incident_id, workflow_id, error_summary, attempt, timestamp}` |
| `agent.retrying` | `{agent_id, agent_name, incident_id, workflow_id, timestamp}` |
| `workflow.started` | `{workflow_id, incident_id, timestamp}` |
| `workflow.completed` | `{workflow_id, incident_id, summary, timestamp}` |

### `/ws/incidents`

| Type | Payload |
|------|---------|
| `incident.created` | `{incident_id, tracking_id, workflow_id, timestamp}` |
| `incident.status_changed` | `{incident_id, old_status, new_status, reason, actor, timestamp}` |
| `incident.verified` | `{incident_id, verification_status, actor, rationale, timestamp}` |
| `incident.assigned` | `{incident_id, assigned_to, actor, timestamp}` |
| `alert.approved` | `{alert_id, incident_id, approved_by, timestamp}` |
| `alert.rejected` | `{alert_id, incident_id, rejected_by, reason, timestamp}` |
