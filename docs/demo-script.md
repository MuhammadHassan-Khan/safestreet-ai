# SafeStreets AI — Demo Script (for Judges)

## Overview

A 5-minute walkthrough of the SafeStreets AI prototype, demonstrating the end-to-end multi-agent workflow, privacy protections, and admin/reviewer controls.

## Script

### 1. Opening (30 sec)

> "SafeStreets AI is a smart-city safety reporting prototype. Residents can report incidents, the system runs a deterministic multi-agent workflow, and staff review and approve public alerts — all without ever contacting emergency services automatically."

### 2. Demo Mode & Synthetic Data (45 sec)

> "Demo Mode is on by default. No API keys are required. At startup, 16 synthetic Karachi incidents are seeded — every one carries `is_synthetic=true` and `source=demo`, and is labelled 'Demo data' throughout the UI. This lets judges explore the full workflow using fictional data that is never presented as real."

> "Three test accounts are available on the login page:
> - **Admin**: `admin@safestreets.pk` / `Admin@123`
> - **Reviewer**: `reviewer@safestreets.pk` / `Reviewer@123`
> - **Citizen**: `citizen@safestreets.pk` / `Citizen@123`"

### 3. Citizen Report Submission (60 sec)

> "A resident opens the 'Report an Incident' page, picks a category (e.g. 'Fire / Smoke'), describes what happened, and optionally uploads an image. The form validates: category required, description required, consent checked, image under 5 MB and JPEG/PNG/WebP."

> "Upon submission, the user receives a tracking ID in `KHI-YYYY-NNNNNN` format. The workflow runs synchronously — a few seconds — and the page updates with the result: classification, risk score, verification status, and any agent outcomes."

> "Key privacy: the public dashboard shows coarsened grid coordinates (stepped down from the original). Exact latitude/longitude and reporter contact are only visible to signed-in staff."

### 4. Agent Workflow Walkthrough (45 sec)

> "Let me show the agent activity. On the 'Agents' page, there's a live event stream that runs over WebSocket `/ws/agents`. Every agent start, completion, retry, and failure is streamed in real time. Below the stream, a roster shows each of the 9 agents with their state, total runs, and failure count."

> "Clicking a workflow run expands every agent's structured output: duration in ms, success/failure, and a brief summary. Failed agents are explicitly noted — the orchestrator continues with graceful degradation; outputs are never fabricated."

### 5. Reviewer Review & Alert Approval (60 sec)

> "Switching to the reviewer account. The 'Alerts' page shows pending public alert drafts. These are created by the Notification agent only after deterministic safety checks pass. They are stored as `pending` and are **not** visible publicly until a human approves them."

> "I can click 'Approve' — the alert is delivered in-app immediately, and the decision is written to the audit log. Or I can 'Reject' with a reason (minimum 3 characters); the draft is never published."

> "From the admin workspace, I can review the human review queue, change incident status using transition chips, and inspect the audit trail of every moderation decision."

### 6. Analytics & Safety Index (30 sec)

> "The 'Analytics' page shows descriptive statistics: Community Safety Index (rule-based, 0-100, clamped), reporting trends, risk distribution, zones, verification status, and AI Safety Insights — all generated from current incident data. A transparency section explains exactly how each number is produced, including the formula and data provenance."

### 7. Closing (15 sec)

> "That's SafeStreets AI. A privacy-conscious, explainable, multi-agent smart-city reporting prototype. All deterministic rules, no LLM fabrications, human approval before any public alert, and PII never exposed publicly. Thank you."

## Judge Notes

- The prototype is fully functional with no external dependencies in Demo Mode.
- 125 backend tests pass; frontend builds successfully.
- Privacy by design: coarsened grids, staff-only fields, no auto-emergency.
- The workflow is real (not mocked) — each agent execution is persisted and inspectable.