# Development progress

Updated: 2026-12-31

## Phase 1 — foundation

### Implemented

- Created npm workspaces for React/Vite and Express/TypeScript, plus the FastAPI service.
- Added the local Compose graph for frontend, API, one-shot Prisma migration, AI service, PostgreSQL, Redis and Mailpit.
- Added non-root backend/AI images, environment validation, root npm scripts, Tailwind v4 and shadcn component configuration.
- Added Prisma 7 PostgreSQL schema and migrations for users, workspace membership, repositories, reviews/jobs, files/findings, scores, notifications, refresh sessions, verification tokens and reset tokens.
- Added live/readiness endpoints; API readiness checks PostgreSQL and Redis.
- Implemented a React dashboard backed by per-user database counts and API proxy configuration.

### Validation

- Runtime inventory: Node.js v24.3.0, npm v11.4.2 initially, Python v3.14.2, Docker v28.0.4 and Compose v2.34.0.
- npm 11.4.2 first rejected an invalid React version (fixed) and then hit an internal Arborist `edgesOut` crash. Dependencies and lockfile were installed with npm v11.21.3, now pinned in `package.json`.
- `npm rebuild prisma @prisma/engines esbuild bcrypt` completed; this is needed with this npm version's install-script policy.
- `docker compose --env-file .env.example config` succeeds. Docker CLI is present, but Docker Desktop is not installed and no daemon is available; `docker compose up` therefore cannot start PostgreSQL, Redis, Mailpit or app containers here.
- Used installed PostgreSQL 18.3 to create an isolated temporary cluster under `/tmp` on port 55432. `pg_isready` and a SQL `SELECT version()` succeeded.
- Prisma 7.10.1 schema validation and client generation succeeded. Migrations `20261231065833_init` and `20261231092804_add_auth_tokens` were generated and applied to the temporary `codeguard_dev` database.
- Redis server is unavailable in the host environment, so Redis connectivity/readiness and Compose container startup are not verified.
- `npm run dev` started Vite, Express and Uvicorn on loopback. Vite returned HTTP 200, API `/health/live` returned 200, AI `/health/ready` returned 200, and unauthenticated dashboard access returned 401. API `/health/ready` correctly reported PostgreSQL `ok` and Redis `unavailable` (503).

## Phase 2 — identity and account management

### Implemented

- Registration, login, logout, refresh, one-time refresh rotation, session replay rejection, current-user lookup and session revocation/listing.
- bcrypt password hashing, short-lived HS256 access JWTs, hashed server-side refresh tokens, HttpOnly/SameSite refresh cookies and origin checks on cookie-authenticated operations.
- Per-route authentication rate limits, account suspension checks, email verification, password reset with token hashing/expiry/single use, and revocation of sessions after password reset.
- Profile read/update and authenticated account settings for profile and active sessions.
- Production requires explicit JWT secrets and SMTP. Compose configures Mailpit and requires email verification; direct local development defaults verification off unless enabled.
- Authentication/authorization checks protect `/auth/me`, `/users/me`, session APIs and dashboard summary metrics.

### Validation

- `npm run typecheck`, `npm run lint` and `npm run build` passed after auth/account changes.
- Frontend Vitest/Testing Library: 2 passed.
- Backend Vitest: 16 passed with `DATABASE_URL` and `TEST_DATABASE_URL` pointed to the temporary PostgreSQL database. Coverage includes validation, protected routes, origin rejection, registration/login, refresh rotation/replay rejection, password reset, email verification, session invalidation, dashboard scoping and health behavior.
- FastAPI Pytest: 2 passed without warnings after moving TestClient to `httpx2`.
- Build output is split by route; largest emitted JS chunk is 360.12 kB (uncompressed).
- SMTP delivery through Mailpit remains unverified because Docker Desktop is unavailable. Integration tests inject valid DB token rows directly; they do not verify SMTP delivery.
- `npm audit` has four high findings rooted in Prisma 7's `effect`/`mysql2` dependency chain. Non-forced `npm audit fix` removed the Monaco/DOMPurify advisories. npm's suggested forced fix downgrades Prisma to 6.19.3, so it was not applied; Prisma 8.0.1 is incompatible with this installed Node 24.3 runtime.

## Remaining work and blockers

- Start the Docker Compose graph and verify PostgreSQL 17, Redis, Mailpit and container health once Docker Desktop is available.
- Add Monaco review submission, background workers/BullMQ and supported deterministic analyzers (ESLint/Bandit/Semgrep); current AI service only provides health endpoints.
- Complete authorization/workspace routes, GitHub OAuth/webhooks, issue flows, report exports and AI analysis.
- Add CI and broader end-to-end/security tests. OAuth/OpenAI/SMTP production credentials are not configured.

## Next actionable checkpoint

Add an authenticated code submission UI and deterministic analysis pipeline that works without OpenAI. Keep repository code unexecuted and write analyzer tests before wiring the findings into the review dashboard.
