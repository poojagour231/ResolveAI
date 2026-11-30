# ResolveAI — Enterprise AI Complaint Intelligence & Resolution Platform

ResolveAI is a customer support operations workspace designed to triage, prioritize, route, monitor, and draft responses for multi-channel customer complaints.

## Architecture

- **Frontend**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons (`src/`)
- **Backend**: Node.js + Express (`server.ts`, `server/`)
- **AI Engine**: Server-side OpenRouter chat completions with configurable primary/fallback models, bounded retries, structured JSON validation, and server-only credentials (`server/openrouter.ts`)
- **Deterministic Priority & Escalation Engine**: Policy rules evaluate safety, fraud, legal threats, financial deductions, account lockouts, and repeat complaint signals alongside the AI urgency assessment (`server/priorityEngine.ts`)
- **Duplicate Detection**: Normalized token/bigram Jaccard similarity and order ID matching (`server/duplicateEngine.ts`), with optional on-demand OpenRouter similarity explanation
- **Persistence**: Atomic server-side JSON persistence (`data/resolveai-store.json`) via `server/storage.ts`. Note: Firebase Firestore and Firebase Authentication are not provisioned in this workspace, so records persist on the local server instance across refreshes and restarts rather than across distributed multi-tenant cloud nodes.

## Features Implemented

1. **Overview Dashboard**: Live KPIs, category/urgency/status distributions, daily trend chart, urgent priority queue, and recent activity feed calculated strictly from stored complaint records.
2. **AI Complaint Analysis Workspace**: Multi-field complaint intake with scenario selector, client & server validation, structured AI classification, deterministic policy review, duplicate scanning, and explicit error/retry states.
3. **Smart Inbox (3-Panel Workspace)**: Views/filters, scannable queue with SLA countdowns, ticket assignment (department & agent), status workflow, manual priority overrides with audit reasons, internal notes, and chronological activity timeline.
4. **Customer Response Copilot**: Editable reply draft assistant with tone/length/simplification/translation controls, copy button, and human-review status tracking (explicitly labeled as draft-only; no external email/messaging integration).
5. **SLA Monitoring**: Configurable per-urgency response targets (default demo targets: Critical 15m, High 60m, Medium 240m, Low 1440m), live On Track / At Risk / Breached states, and resolved-ticket exclusion.
6. **Escalations & Analytics**: Dedicated escalation watchlist, filtered reporting, recurring pattern grouping, and RFC-4180 CSV export.
7. **Demo Dataset Controls**: Optional seeding and reset of 5 clearly marked sample complaints (`isDemo: true`).

## Local Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure OpenRouter on the server in `.env` (see `.env.example`):
   - `OPENROUTER_API_KEY` (server-only secret)
   - `OPENROUTER_MODEL` (defaults to `google/gemini-2.5-flash`)
   - `OPENROUTER_FALLBACK_MODEL` (defaults to `openai/gpt-4o-mini`)
   - Optionally set `APP_URL` for the OpenRouter HTTP-Referer header.
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   npm start
   ```
