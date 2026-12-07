# Stelix chat API root cause and repair report

## A. Root cause

The request lifecycle is:

`useAgentChat` → `sendAgentMessage` → `apiFetch` → `POST /api/agent/chat` → JWT verification → Zod body validation → `AgentController.chat()` → `AgentService.chat()` → `AgentExecutionStore.beginOrResumeRun()` → PostgreSQL.

`useAgentChat` supplies an idempotency key. JWT verification is local token verification and does not query PostgreSQL. After validation and controller logging, `AgentService.chat()` calls `beginOrResumeRun()` before loading chat history or calling Groq. That store method acquires a transaction advisory lock and then selects from `agent_runs`.

The exact Drizzle SQL for the first lookup is:

```sql
select "id", "user_id", "idempotency_key", "request_hash", "user_message", "status", "assistant_response", "error_code", "created_at", "updated_at"
from "agent_runs"
where ("agent_runs"."user_id" = $1 and "agent_runs"."idempotency_key" = $2)
limit $3
```

The query was generated from the current Drizzle builder with redacted sample parameters. Reproducing the equivalent read-only query against the currently configured local database returned PostgreSQL **`42P01` — `relation "agent_runs" does not exist`**. The same catalog inspection found `agent_action_executions` absent. Thus the observed `DATABASE_MIGRATION_REQUIRED` 503 is consistent with a missing agent ledger table and is raised before chat history lookup or Groq invocation. The API’s error middleware correctly maps PostgreSQL `42P01` and `42703` to that structured 503.

## B. Changes made

Only the following task-specific changes were made; the pre-existing modified and untracked worktree was preserved:

- `server/src/agents/agent.service.ts`: changed the agent model to `openai/gpt-oss-20b`.
- `server/src/services/assistant.service.ts`: changed its three AI calls to the same account-available model.
- `server/src/services/dashboard.service.ts`: changed its AI call to the same model.
- Added this report.

The old `llama-3.3-70b-versatile` ID was missing from the active model list for the configured Groq credential. The replacement appeared in that account’s model list, and Groq’s tool-use documentation lists it as supporting tool use. The change addresses a separate provider failure that would remain after the database issue was fixed. It does not make the chat endpoint operational while `agent_runs` is absent.

## C. Database verification

Environment loading was rechecked. With no `DATABASE_URL` in the process environment, `server/src/env.ts` loads `server/.env.local` first and then `.env`; dotenv’s default behavior does not override an already set value. The effective local backend target is `localhost/stelix_dev` from `.env.local`. The `.env` file separately contains a Neon `neondb` target, but it is overridden locally. No Node or Next server process was running during this inspection.

Final configuration recheck: `.env` points to Neon host `[redacted Neon endpoint]`, database `neondb` (region `ap-southeast-1`). The currently effective non-production config remains `.env.local` → `localhost/stelix_dev`. The host gives the configured endpoint identifier; this session has no Neon CLI, Neon management API credential, or Neon management connector, so the Neon project and branch association cannot be independently verified. In particular, I cannot prove from this endpoint string alone that it is the intended main application branch and distinct from the separate production database.

No backup/snapshot identifier or recovery branch could be obtained. Since both target separation and recoverable backup are mandatory preconditions, local configuration was not changed, Neon was not contacted, and no migration was run in this final configuration attempt.

The current local `stelix_dev` catalog showed:

- `users`, `ai_chats`, `user_preferences`, `tasks`, and the productivity tables from `0001` exist.
- `agent_runs` and `agent_action_executions` do not exist.
- The four indexes from `0002` (`corsair_accounts_tenant_id_idx`, `corsair_accounts_integration_id_idx`, `corsair_entities_account_id_idx`, `corsair_events_account_id_idx`) do not exist; their referenced columns do exist locally.
- `public.__drizzle_migrations` does not exist, so the current local database has no verifiable Drizzle migration journal. Its state cannot safely be inferred as “0001 applied” merely from the presence of some tables.

The isolated local `stelix_test` database was separately identified, and its agent tables exist. Its Drizzle journal table was also absent. No automated tests used Neon.

Migrations `0001`–`0003` were reviewed in the repository. They create enums/tables, foreign keys, and indexes; no `DROP`, `TRUNCATE`, row rewrite, or data-delete statement was found. `0002`’s indexed columns exist in the inspected local development DB. `0003` creates the missing agent tables and references `users.id`. These observations do **not** prove compatibility with the intended Neon branch.

No database was modified. The Neon project/branch and its separation from the distinct production database could not be verified with available Neon management access, and no recoverable Neon backup/branch snapshot was established. The migration runner was not invoked. Treating `.env.local` as the intended Neon target or running `0001` against `stelix_dev` would be unsafe: the effective target is local development, some `0001` tables already exist, and there is no migration journal.

## D. AI provider verification

- `GROQ_API_KEY` is non-empty in the effective local environment; its value was never printed.
- A read-only Groq model-list request returned HTTP 200, so the credential was accepted.
- `llama-3.3-70b-versatile` was not present in the returned active model IDs.
- `openai/gpt-oss-20b` was present and active.
- Two live calls through the installed `groq-sdk` succeeded: a plain completion returned assistant text, and a forced harmless `echo` tool call returned `finish_reason: tool_calls` with the expected function and JSON arguments. No Stelix external tool executed in this check.
- The SDK is configured with a 30-second timeout and two retries. The tested temperature and tool-call response shape worked with the replacement model.

Groq docs list `openai/gpt-oss-20b` as supporting tool use: [Groq Tool Use Overview](https://console.groq.com/docs/tool-use/overview).

## E. Test results

| Command/check | Result |
|---|---|
| `npm run typecheck` (server) | Passed |
| `npm run build` (server) | Passed |
| Full `npm test` with only local `stelix_test` selected | **14 files passed; 130 tests passed; 0 failed; 0 skipped** |
| `agent-service.test.ts` | 1 file passed; 9 tests passed |
| Frontend `npx tsc --noEmit` | Passed |
| Frontend `npm run lint` | Passed with one existing warning in `client/lib/api/client.ts:63` about `window.location.href` navigation |
| `git diff --check` | The plain command flags CRLF terminators on the four modified AI model lines as trailing whitespace. `git -c core.whitespace=cr-at-eol diff --check` passes while respecting the files’ existing CRLF line endings. |
| Frontend `npm run build` | Failed in Turbopack while creating a worker/binding to a port (`Operation not permitted`), including an approved retry; no source diagnostic was emitted |

The full backend suite initially failed when run sandboxed because it could not reach local PostgreSQL or spawn the subprocess used by the safety test. The approved run against `stelix_test` passed 130/130. The two failed results from the earlier production-readiness turn used an incorrect local test DB password and are superseded by this verified test run.

## F. Browser and live API verification

No backend/frontend process was running. No authenticated `POST /api/agent/chat`, health/readiness HTTP request, browser chat rendering, persistence assertion, repeated-idempotency HTTP test, or Gmail/Calendar agent request was performed. The local SQL reproduction establishes the database failure mechanism, but it is not a live HTTP test. Playwright and browser console/network checks were not run because a safe, migrated application database target is unavailable. No claim is made that the chat API currently works end-to-end.

## G. Remaining risks

1. **Critical:** Effective local backend configuration targets `stelix_dev`, while the stated primary target is Neon `neondb`. Confirm the desired local backend configuration without replacing user-managed environment files.
2. **Critical:** Neon identity, project, branch, and exclusion of the separate production DB remain unverified; no recoverable backup exists from this session. No migration may proceed until these safeguards are completed.
3. **Critical:** `agent_runs` and `agent_action_executions` are missing from the currently effective database; the chat request remains blocked before Groq.
4. **High:** The Neon schema, migration journal, indexes, constraints, and all model-required columns have not been read or compared. The reported Neon migration state from earlier investigation is not independently confirmed in this run.
5. **High:** The currently changed code has not been run through an HTTP chat flow, and messages have not been shown to persist or render in the browser.
6. **High:** Frontend production build remains blocked by the Turbopack worker permission error; Playwright and Axe remain unverified.
7. The dashboard and assistant model call sites were updated because they used the same unavailable ID. Their live HTTP flows were not independently exercised.

## H. Final verdict

**NOT READY — BLOCKERS REMAIN**

## I. Follow-up local repair and release verification — 2026-12-07

The database statements in sections C, F, and G describe the state **before** the follow-up repair below. They are historical evidence and are superseded for the local development database only.

- Created `/home/akhtarraza/backups/stelix/stelix_dev_pre_migrations_20261207_175007.dump` from the local Docker PostgreSQL 15 database `localhost:5433/stelix_dev` using custom-format `pg_dump`.
- Verified the backup was non-empty (76 KiB), its `pg_restore --list` catalog was readable (131 entries), and recorded SHA-256 `bedfed2b98f7887866584276918cf2237a3f3e52cf129bac6275c6829a4cb3ed`. This is a local development backup, not a Neon or Render backup.
- Ran the repository's `npm run migrate` from `server/` while `.env.local` continued to select `localhost:5433/stelix_dev`. The migration runner reported completion.
- Read-only verification confirmed four Drizzle migration journal entries; `agent_runs` and `agent_action_executions` now exist; all four `0002` tenant indexes and the `0003` agent execution indexes exist; existing local counts remained 12 users, 16 tasks, and 9 bookmarks.
- Restarted the local backend. TypeScript watch compilation reported zero errors and `GET /api/health` returned HTTP 200.
- A live Groq SDK request using `openai/gpt-oss-20b` returned `Hello!` successfully. This verifies provider connectivity only, not a complete authenticated `/api/agent/chat` request.
- Release validation: server typecheck passed; isolated local PostgreSQL test suite passed (14 files, 130 tests); client lint passed with one navigation warning; client production build passed (25 routes). A first test invocation without the exported test `DATABASE_URL` was correctly rejected by the test DB safety guard; the subsequent run explicitly targeted `127.0.0.1:5433/stelix_test` and passed.
- No Neon database, Render database, or production database was contacted or modified. The Render service's production `DATABASE_URL` identity and migration state remain unverified. Do not release the server migration to Render production until its target database and backup/recovery path are verified.
