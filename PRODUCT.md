# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- Karachi residents reporting street safety incidents and hazards.
- Authorized reviewers and administrators monitoring reports, approving public alerts, and managing incident response.

## Product Purpose

SafeStreets AI lets residents submit street-safety reports and gives authorized staff a shared command center for reviewing incidents, inspecting agent workflows, tracking public alerts, and understanding safety trends across Karachi.

Success means reports move through transparent, inspectable processing without presenting uncertain AI output as verified fact.

## Positioning

SafeStreets AI combines community reporting, deterministic guardrails, a multi-agent workflow, and human approval in one privacy-preserving safety platform. It makes every automated assessment inspectable and keeps public alert delivery behind human review.

## Operating Context

- Residents submit reports with a category, description, area, optional location, and optional evidence.
- Staff review incidents, verification outcomes, risk assessments, workflow events, alert drafts, audit history, and user roles.
- The product operates in Karachi and presents public coordinates only at a coarsened grid.
- Demo Mode uses clearly labelled synthetic incidents and demo accounts.

## Capabilities and Constraints

- Next.js App Router frontend with TypeScript and Tailwind CSS.
- FastAPI backend with SQLite by default and optional PostgreSQL/PostGIS configuration.
- Multi-agent workflow with real-time WebSocket events.
- Public views omit exact coordinates and reporter contact; staff-only fields remain restricted.
- Public alert drafts require reviewer/admin approval.
- Rules-based classification and risk scoring remain outside LLM control.
- Demo data must never be presented as real.
- No automatic contact with emergency services.

## Brand Commitments

- Name: SafeStreets AI.
- Product voice: calm, clear, transparent, and safety-focused.
- The existing citizen-facing and staff-facing workflows are durable; redesign should preserve behavior, terminology, routes, and information architecture.
- Visual direction: use a restrained black, white, and dark-blue palette.
- Avoid gradients, glow effects, futuristic decoration, and iPhone-like rounded consumer-app styling.

## Evidence on Hand

- [README.md](README.md) documents the product, architecture, pages, demo mode, and safety constraints.
- [frontend/app/](/Users/IQRA%20TRADERS/safestreets-ai/frontend/app) contains the routed web application.
- [frontend/components/](/Users/IQRA%20TRADERS/safestreets-ai/frontend/components) contains shared interface components.
- Existing demo accounts, synthetic data, and backend tests are documented in the repository.

## Product Principles

- Keep uncertainty visible: claims, assessments, and demo records must be clearly labelled.
- Preserve privacy: public views show only coarsened location and non-sensitive data.
- Make human review explicit: automated output never bypasses approval gates.
- Favor scanability and operational clarity over decorative spectacle.
- Keep the interface warm, approachable, and understandable for both residents and staff.

## Accessibility & Inclusion

- Maintain keyboard focus visibility, semantic controls, readable contrast, and responsive layouts.
- Preserve labels and assistive text for forms, filters, navigation, and status information.
