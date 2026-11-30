# Stelix — AI Productivity Command Center

Stelix is a full-stack productivity workspace that brings Gmail, Google Calendar, and AI-assisted workflows into one interface. It is designed around the way work actually happens: an email leads to a meeting, a meeting creates follow-ups, and those actions should not require constantly switching between separate tools.

The application connects to users' Google services and provides a unified place to manage email, schedule events, review daily activity, and ask an AI assistant for productivity summaries.

> **Project note:** Stelix is a portfolio and learning project. This README documents implemented code and development workflows; external OAuth, email, AI, database, and deployment configuration must be supplied and verified independently before running it in a real environment.

## Core Features

### Unified workspace
- Dashboard with email activity, upcoming meetings, connected integrations, and daily overview
- Command Center with quick actions, productivity widgets, recent activity, and command palette
- Progressive loading, loading skeletons, and error/empty states across key views

### Gmail
- Connect a Google account through the integration flow
- Browse inbox and sent messages
- Search email and open message details
- Compose and send email
- Reply workflow in the mail interface

### Google Calendar
- Month, week, day, and agenda views
- List and search calendar events
- Create, edit, reschedule, and delete events
- View event details, attendees, and meeting information

### AI productivity assistant
- Natural-language intent classification using Groq
- Inbox summaries and email overviews
- Calendar and upcoming-meeting summaries
- Daily focus and priority-oriented responses
- Conversation history persisted in PostgreSQL

The assistant currently classifies requests into focus, summarize, calendar, email, and unknown intents. It is a productivity assistant for these supported workflows, not a general-purpose autonomous agent.

### Accounts and integrations
- Email/password registration and login
- Google OAuth sign-in
- Email verification and password reset flows
- JWT authentication using HTTP-only cookies
- Profile updates and avatar uploads
- Connect and disconnect Gmail / Google Calendar integrations

## Screens and Routes

| Route | Purpose |
|---|---|
| `/` | Landing page |
| `/login`, `/signup` | Authentication |
| `/dashboard` | Productivity overview |
| `/command-center` | Unified workspace and quick actions |
| `/inbox`, `/mail` | Email browsing and message workflows |
| `/calendar` | Calendar and event management |
| `/assistant`, `/agent` | AI assistant interfaces |
| `/settings` | Profile and integration settings |

## Technology Stack

| Area | Technologies |
|---|---|
| Frontend | Next.js 16 (App Router), React 19, TypeScript |
| UI | Tailwind CSS v4, Radix UI, shadcn-based components, Lucide |
| Forms and validation | React Hook Form, Zod |
| Backend | Node.js 22, Express 5, TypeScript |
| Database | PostgreSQL, Drizzle ORM |
| Authentication | JWT, bcrypt, Google OAuth |
| Google integrations | Corsair SDK, Gmail API, Google Calendar API |
| AI | Groq SDK, Llama 3.3 70B Versatile |
| Email | Resend |
| Media | Cloudinary |
| Testing | Vitest |
| CI | GitHub Actions |

## Architecture

The repository is split into two independently installed applications:

- **Client:** Next.js App Router application. It contains route pages, UI components, hooks, API helpers, and client-side authentication/provider setup.
- **Server:** Express API. Its layered structure separates routes, controllers, services, repositories, validation, middleware, and database access.

```text
stelix/
├── .github/
│   └── workflows/
│       └── ci.yml
├── client/
│   ├── app/
│   ├── components/
│   ├── hooks/
│   ├── lib/
│   ├── types/
│   └── .env.example
├── server/
│   ├── src/
│   │   ├── agents/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── db/
│   │   ├── middleware/
│   │   ├── models/
│   │   ├── repositories/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── tests/
│   │   └── validations/
│   └── .env.example
└── README.md
```

## Getting Started

### Prerequisites

- Node.js **22.x** (the server package declares `>=22 <23`)
- npm
- PostgreSQL database
- Google OAuth credentials
- Corsair credentials for Gmail and Calendar integrations
- Groq API key for AI features

### 1. Clone the repository

```bash
git clone https://github.com/AkhtarRazaMirza/stelix.git
cd stelix
```

### 2. Configure the backend

```bash
cd server
npm install
cp .env.example .env
```

Set the required values in `server/.env`. The main configuration groups are:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `PORT` | API port (example: `8000`) |
| `APP_URL` | Frontend URL used by auth redirects |
| `CORS_ORIGIN` | Allowed frontend origin(s) |
| `JWT_ACCESS_TOKEN_SECRET` | Access-token signing secret |
| `JWT_EMAIL_VARIFICATION_TOKEN_SECRET` | Email-verification token secret |
| `JWT_PASSWORD_RESET_SECRET` | Password-reset token secret |
| `GOOGLE_OAUTH_CLIENT_ID` / `GOOGLE_OAUTH_CLIENT_SECRET` | Google sign-in credentials |
| `GOOGLE_OAUTH_REDIRECT_URI` | Google sign-in callback URL |
| `CORSAIR_OAUTH_REDIRECT_URI` | Gmail / Calendar integration callback URL |
| `CORSAIR_DEV_KEY` / `CORSAIR_KEK` | Corsair integration credentials and encryption key |
| `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` | Avatar image uploads |
| `RESEND_API_KEY` / `EMAIL_FROM` | Verification, reset, and transactional email |
| `GROQ_API_KEY` | AI assistant |
| `TAVILY_API_KEY` | Optional search-provider configuration |

The complete variable list and cookie options are documented in [server/.env.example](server/.env.example). Use unique, randomly generated secrets and never commit real credentials.

### 3. Prepare the database

Create a PostgreSQL database and set its connection string in `DATABASE_URL`. From the server directory, run the repository's migration command:

```bash
npm run db-migrate
```

### 4. Configure the frontend

Open a second terminal:

```bash
cd client
npm install
cp .env.example .env.local
```

Set the frontend environment values:

```env
NEXT_PUBLIC_API_URL=http://localhost:8000/api
NEXT_PUBLIC_GOOGLE_CLIENT_ID=your-google-oauth-client-id
```

Only public client configuration belongs in `NEXT_PUBLIC_*` variables. Never place server secrets in the frontend environment.

### 5. Start the applications

Start the API from the server directory:

```bash
npm run dev
```

Start the frontend from the client directory:

```bash
npm run dev
```

The example local URLs are:

- Frontend: http://localhost:3000
- API: http://localhost:8000

Ensure the Google OAuth redirect URLs, Corsair callback URL, `APP_URL`, and `CORS_ORIGIN` match your local configuration.

## Development Commands

### Server

| Command | Description |
|---|---|
| `npm run dev` | Start the TypeScript watch development server |
| `npm run build` | Compile TypeScript |
| `npm start` | Run the compiled server |
| `npm run typecheck` | Type-check without emitting files |
| `npm test` | Run Vitest tests |
| `npm run test:watch` | Run tests in watch mode |
| `npm run db-generate` | Generate Drizzle migrations |
| `npm run db-migrate` | Apply Drizzle migrations |
| `npm run db-studio` | Open Drizzle Studio |

### Client

| Command | Description |
|---|---|
| `npm run dev` | Start Next.js development server |
| `npm run build` | Build the production application |
| `npm start` | Start the production server |
| `npm run lint` | Run ESLint |

## Testing and Continuous Integration

The backend test suite uses Vitest. Run it from `server/`:

```bash
npm test
npm run typecheck
npm run build
```

The GitHub Actions workflow in `.github/workflows/ci.yml` runs on pushes and pull requests targeting `main`. It provisions PostgreSQL for the backend job, then runs server type-checking, migrations, tests, and build. The client job installs dependencies, runs ESLint, and builds the Next.js application.

A green CI run verifies the checks in that workflow; it does not by itself verify live third-party OAuth credentials, provider quotas, production secrets, or deployment configuration.

## Security and Configuration Notes

- Keep server credentials in `server/.env`; do not commit real secrets.
- Authentication uses bcrypt password hashing and JWTs in HTTP-only cookies.
- The server includes request validation and security middleware; the frontend configures a Content Security Policy and related response headers.
- Cookie, CORS, OAuth callback, and CSP settings must be aligned with the actual frontend and API origins in each environment.
- Review provider permissions and test account isolation before connecting real user accounts.

## What I Learned

Building Stelix involved working across several real-world full-stack concerns:

- Designing a layered Express API and PostgreSQL data model
- Implementing authentication, OAuth callbacks, and cookie-based sessions
- Integrating Gmail and Google Calendar through a provider SDK
- Building AI-assisted workflows around real application data
- Managing environment-specific configuration and browser security policies
- Writing backend tests and adding CI checks with a PostgreSQL service

## Author

**Akhtar Raza Mirza**

- Portfolio: https://www.akhtarraza.in/
- GitHub: https://github.com/AkhtarRazaMirza
- LinkedIn: https://www.linkedin.com/in/akhtarraza-dev/

---

If you find an issue or have a suggestion, feel free to open a GitHub issue or pull request.
