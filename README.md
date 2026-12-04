# Stelix — Unified Personal Productivity Operating System

Stelix is a personal operating system for work, focus, and everyday life — uniting Gmail, Google Calendar, AI-assisted workflows, task management, Pomodoro focus tracking, personal finance and budgets, bookmarks, habit streaks, quick capture notes, daily reviews, and weather telemetry in one cohesive application.

## Why Stelix Exists

Most productivity tools split your life into disconnected silos: an email client here, a calendar there, a separate task board, a timer tab, and an expense sheet. In reality, work and personal life flow together: an email generates a task, a task gets scheduled on your calendar, a Pomodoro session logs focus against that task, and end-of-day reviews capture what actually shipped.

Stelix brings those workflows under one account, one PostgreSQL database, one Express REST API, and one consistent Next.js interface — without discarding Gmail, Google Calendar, or AI assistant workflows.

## Architecture Overview

- **Frontend (`client/`):** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Radix UI (`shadcn/ui`), Recharts, Sonner, Playwright + Axe E2E suite.
- **Backend (`server/`):** Express 5, TypeScript, Zod validation, JWT + Google OAuth authentication, CSRF protection, per-route rate limiting, Corsair integrations (Gmail & Google Calendar), Groq AI agent with 9 productivity tools alongside email/calendar tools.
- **Database (`server/drizzle/`):** PostgreSQL + Drizzle ORM under one shared `users` identity (`uuid` primary key with strict multi-tenant `user_id` ownership and cascade deletion).

## Core Modules & Capabilities

### Workspace & AI Command Center (`/command-center`, `/dashboard`, `/mail`, `/inbox`, `/assistant`, `/agent`)
- **Command Center & AI Assistant:** Natural-language command bar (`Ctrl/Cmd + K`) and Groq-powered AI agent able to read/send emails, schedule/update meetings, summarize daily productivity, create/complete/delete tasks, start focus timers, inspect budget utilization, check habit status, and capture quick notes.
- **Unified Overview Dashboard (`/dashboard`):** Cross-module KPIs, date-range filters (`Today`, `7d`, `30d`, `90d`, `Custom`), spending charts, overdue/active task queues, Gmail & Google Calendar summaries, weather snapshot, and recent notes.

### Personal Productivity Modules (`/tasks`, `/focus`, `/finance`, `/bookmarks`, `/habits`, `/notes`, `/weather`, `/calendar`)
- **Tasks & Workflows (`/tasks`):** Kanban board (`Todo`, `In Progress`, `Done`) and accessible table view, priorities, deadlines with overdue indicators, tags, notes, recurring task scheduling (`daily`, `weekly`, `monthly`), search/filters, sorting, and bulk status updates.
- **Focus & Pomodoro Timer (`/focus`):** Server-authoritative timestamp state (`targetEndAt`) that survives reloads and sleep without relying on `setInterval` alone, task linking, configurable durations, auto-switching, sound chimes, browser notifications, 7-day focus chart, and session history.
- **Finance & Budgets (`/finance`):** Manual income and expense ledger (default `INR`, configurable in settings), monthly budgets per category with utilization warnings, Recharts category & cashflow charts, and CSV export.
- **Bookmarks (`/bookmarks`):** Folder & tag organization, favorites, full-text search, normalized per-user duplicate URL prevention (`409 Conflict`), safe `rel="noopener noreferrer"` outbound links, and CSV export.
- **Habits & Daily Streaks (`/habits`):** Daily habit toggles across a 7-day grid, weekly targets, automatic streak tracking, color coding, and archive/restore support.
- **Quick Capture & Daily Review (`/notes`):** Frictionless inbox capture, 1-click **Convert to Task** transactions, searchable notes, and end-of-day reflection logs with mood tracking.
- **Unified Calendar & Planner (`/calendar`):** Combines Google Calendar meetings, local personal planner time blocks, and task deadlines on Month, Week, Day, and Agenda views — usable even before linking Google Calendar.
- **Weather Forecast (`/weather`):** Server-proxied OpenWeatherMap current conditions and 5-day forecast with 10-minute caching, geolocation support, `°C`/`°F` unit switching, and graceful unconfigured fallback when `OWM_API_KEY` is omitted.
- **Settings & Data Portability (`/settings`):** Profile management, currency/timezone/weather/Pomodoro preferences, Gmail & Google Calendar OAuth controls, full JSON workspace archive download, CSV exports, and permanent account deletion.

## Repository Structure

```text
client/
├── app/
│   ├── agent/             # AI Agent workflow page
│   ├── assistant/         # Conversational assistant
│   ├── bookmarks/         # Bookmark manager + CSV export
│   ├── calendar/          # Unified Google Calendar + personal planner + deadlines
│   ├── command-center/    # Cmd+K command bar & unified widgets
│   ├── dashboard/         # Unified cross-module analytics overview
│   ├── finance/           # Income, expenses, monthly budgets & cashflow charts
│   ├── focus/             # Timestamp-persisted Pomodoro timer & history
│   ├── habits/            # Habit tracker & streaks
│   ├── inbox/ & mail/     # Gmail inbox, compose & search
│   ├── login/ & signup/   # Email/password + Google OAuth views
│   ├── notes/             # Quick capture inbox, notes & daily review
│   ├── settings/          # Preferences, integrations, export & account deletion
│   ├── tasks/             # Kanban & list task manager
│   └── weather/           # Server-proxied OpenWeatherMap forecast
└── tests/e2e/             # Playwright end-to-end, Axe & responsive suite

server/
├── drizzle/               # PostgreSQL SQL migrations (0000 + 0001 unified schema)
└── src/
    ├── agents/tools/      # Email, Calendar, and Productivity AI tool definitions
    ├── controllers/
    ├── middleware/        # Auth, CSRF protection, Zod validation, rate limiting
    ├── models/            # Drizzle PostgreSQL schema (users, tasks, focus, finance, etc.)
    ├── repositories/      # Multi-tenant transactional data access layer
    ├── routes/
    ├── services/          # Weather proxy, Pomodoro state machine, Gmail/Calendar orchestration
    ├── tests/             # Vitest unit, DB integration, HTTP & AI tool test suite
    └── validations/       # Zod schemas & CSV/URL/recurrence utilities
```

## Running Locally

### Prerequisites
- Node.js 22 (`>=22 <23` recommended)
- PostgreSQL 15+ (Docker `docker-compose.yml` included)

### Setup

1. Install dependencies:
```bash
cd server && npm install
cd ../client && npm install
```

2. Configure environment variables (`server/.env` based on `server/.env.example`, and `client/.env.local` with `NEXT_PUBLIC_API_URL=http://localhost:8000/api`):
```env
DATABASE_URL=postgresql://postgres:postgres@localhost:5433/stelix_dev
CORS_ORIGIN=http://localhost:3000
GROQ_API_KEY=...
GOOGLE_OAUTH_CLIENT_ID=...
GOOGLE_OAUTH_CLIENT_SECRET=...
GOOGLE_OAUTH_REDIRECT_URI=http://localhost:8000/api/auth/google/callback
CORSAIR_OAUTH_REDIRECT_URI=http://localhost:8000/api/integrations/callback
CORSAIR_DEV_KEY=...
CORSAIR_KEK=...
OWM_API_KEY= # Optional: enables live OpenWeatherMap weather forecast
```

3. Apply database migrations:
```bash
cd server
npx drizzle-kit migrate
```

4. Start backend and frontend:
```bash
# Terminal 1 (Backend on :8000)
cd server && npm run dev

# Terminal 2 (Frontend on :3000)
cd client && npm run dev
```

## Verification & Testing

- **Backend unit, PostgreSQL integration, HTTP & AI tests:**
  ```bash
  cd server
  npm run typecheck && npm test && npm run build
  ```
- **Frontend lint, TypeScript & production build:**
  ```bash
  cd client
  npm run lint && npx tsc --noEmit && npm run build
  ```
- **End-to-End Playwright, Accessibility (Axe WCAG 2A/2AA), and Responsive suite:**
  ```bash
  cd client
  PLAYWRIGHT_BASE_URL=http://localhost:3005 npx playwright test
  ```

## Security Design

- Cookie-based JWT auth paired with `x-csrf-protection` header validation on state-changing requests.
- Strict multi-tenant isolation: every query filters by authenticated `req.userId`; all tables cascade on account deletion.
- URL sanitization & formula-injection CSV escaping on bookmarks/expenses exports.
- Server-only secrets (`OWM_API_KEY`, `GROQ_API_KEY`, `CORSAIR_KEK`, JWT secrets) never exposed to client bundles.

## Author

Akhtar Raza — Built for Stelix Unified Productivity Workspace.
