# Development progress

Updated: 2026-12-31

## Phase 1 — foundation

### Implemented

- Created npm workspaces for React/Vite and Express/TypeScript, plus the FastAPI service.
- Added the local Compose graph for frontend, API, one-shot Prisma migration, AI service, PostgreSQL, Redis and Mailpit.
- Added non-root backend/AI images, environment validation, root npm scripts, Tailwind v4 and shadcn component configuration.
- Added Prisma 7 PostgreSQL schema and migrations for users, workspace membership, repositories, reviews/jobs, files/findings, scores, notifications, refresh sessions, verification tokens and reset tokens.
- Added live/readiness endpoints; API readiness checks PostgreSQL and Redis.
- Implemented a React dashboard backed by per-user database counts and recent review summaries, API proxy configuration and root development scripts.

### Validation

- Runtime inventory: Node.js v24.3.0, npm v11.4.2 initially, Python v3.14.2, Docker v28.0.4 and Compose v2.34.0.
- npm 11.4.2 first rejected an invalid React version (fixed) and then hit an internal Arborist `edgesOut` crash. Dependencies and lockfile were installed with npm v11.21.3, now pinned in `package.json`.
- `npm rebuild prisma @prisma/engines esbuild bcrypt` completed; this is needed with this npm version's install-script policy.
- `docker compose --env-file .env.example config` succeeds. Docker CLI is present, but Docker Desktop is not installed and no daemon is available; `docker compose up` therefore cannot start PostgreSQL, Redis, Mailpit or app containers here.
- Used installed PostgreSQL 18.3 to create an isolated temporary cluster under `/tmp` on port 55432. `pg_isready` and a SQL `SELECT version()` succeeded.
- Prisma 7.10.1 schema validation and client generation succeeded. Migrations `20261231065833_init`, `20261231092804_add_auth_tokens` and `20261231095208_add_review_source` were applied to the temporary `codeguard_dev` database.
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
- `npm audit --omit=dev` reports four high findings rooted in Prisma CLI/config transitive `effect` and `mysql2` dependencies. npm's suggested forced fix downgrades Prisma to 6.19.3, so it was not applied; Prisma 8.0.1 is incompatible with this installed Node 24.3 runtime.

## Phase 3 — dashboard, editor and review results

### Implemented

- Added a lazy loaded Monaco editor with file name/language selection and a 100 KB submission limit.
- Added private review history and detail pages with progress polling, cancellation for queued work, findings and score dimensions.
- Added finding selection that focuses the editor line and filters findings by severity.
- Added an owner-scoped API list for review history.
- Connected the dashboard's recent review panel to real user-owned records.

## Phase 4 — code submission, jobs and static analysis

### Implemented

- Added authenticated, rate-limited submission for JavaScript, TypeScript and Python. Source and review records are persisted and owned by the submitting user.
- Added BullMQ queue/worker lifecycle and durable status, progress and failure updates. The worker does not execute submitted source.
- Added controlled ESLint security, reliability and quality rules for JavaScript and TypeScript, plus a FastAPI endpoint that runs Bandit against a temporary source file for Python.
- Added normalized findings and deterministic severity-density-v1 security, reliability, maintainability and performance scores.
- Added list, detail and queued cancellation APIs with owner checks.

### Validation

- `npm run typecheck`, `npm run lint` and `npm run build` passed after review UI and API work.
- `npm test` passed: frontend 2 tests and backend 11 tests, including analyzer tests and database-backed auth integration tests against temporary local PostgreSQL.
- `ai-service/.venv/bin/python -m pytest -q ai-service/tests` passed: 4 tests, including Bandit finding normalization and internal-token rejection.
- `npm run db:validate` and `npm run db:generate` passed against the temporary PostgreSQL configuration.
- `docker compose --env-file .env.example config` previously passed. No Redis or Docker daemon is available, so queued processing, Redis connectivity and end-to-end worker execution remain unverified.
- `npm audit --omit=dev --audit-level=high` exits nonzero with four high findings in Prisma's transitive CLI/config dependency graph; npm's forced fix would downgrade Prisma to 6.19.3.
- Added GitHub Actions CI with PostgreSQL 17 and Redis services, migrations, JS/Python tests, static checks, build and Compose configuration validation. CI has not yet run on GitHub.
- Added database integration coverage that verifies review lists and detail endpoints do not expose another user's reviews. Backend tests now pass: 14.

## Phase 5 — AI review and quality results

### Implemented

- Added a per-review consent timestamp and persisted AI review status, summary and recommendations.
- Added a capability endpoint and an unchecked-by-default consent control. The worker calls the configured OpenAI Responses API only when that review is explicitly opted in; provider failures do not discard local static findings or quality scores.
- Uses a strict structured output schema and disables response storage for the provider call.

### Validation

- Schema migration `20261231100852_add_ai_review_consent` applied successfully to the temporary local PostgreSQL database.
- Integration coverage checks that the capability endpoint matches configured key availability and that an opt-in request is rejected safely when no key exists.
- No OpenAI API key is configured, so a live provider request and result display from a real model remain unverified. Local static analysis stays available without a key.

## Phase 6 — GitHub connection and repositories

### Implemented

- Added GitHub OAuth authorization-code flow with PKCE S256, signed short-lived state cookie and callback state verification.
- Added AES-256-GCM encrypted-at-rest access and refresh tokens, refresh-on-use handling for expiring tokens, and authenticated connect/status/list/link/disconnect APIs.
- Added repository selection UI and linking into an owner workspace. A repository already owned by another workspace is rejected.
- Added raw-body HMAC SHA-256 webhook verification and idempotent delivery metadata storage; unconfigured/invalid signatures are rejected before payload processing.

### Validation and limitations

- Added and applied migration `20261231101435_add_github_integration` to local PostgreSQL.
- Added and applied migration `20261231134802_github_refresh_tokens` to local PostgreSQL.
- Added and applied migration `20261231102006_add_github_webhook_delivery` to local PostgreSQL.
- Added encryption round-trip/tamper tests, GitHub's documented webhook signature vector, and coverage for unconfigured OAuth/webhooks.
- OAuth requests `offline_access` and stores encrypted refresh tokens; repository API calls refresh expired access tokens when a refresh token is available.
- No GitHub OAuth or webhook credentials are configured, so authorization, repository API calls and signed delivery persistence have not been exercised against GitHub. Webhook ingestion records verified delivery metadata; pull request code retrieval, analysis orchestration and review feedback remain pending.

## Phase 7 — notifications and reports

### Implemented

- Added idempotent, owner-scoped review completion notifications with list, mark-one-read and mark-all-read APIs and a notification popover.
- Added an owner-scoped CSV findings export. Formula-leading cells are escaped to reduce spreadsheet injection risk.

### Validation

- Added and applied migration `20261231102500_notification_deduplication` to temporary local PostgreSQL.
- Database integration tests verify notification ownership indirectly through review owner isolation and report owner isolation/formula escaping.
- At the Phase 7 checkpoint, recorded test totals were frontend 2, backend 16, AI service 4. Later security coverage brought backend unit/integration test count to 17; see the current audit checkpoint below for fresh results.

## Phase 8 — security and privacy hardening

### Implemented

- Enforced the 100 KB source limit using UTF-8 byte length at the API boundary.
- Added owner-only permanent review deletion. It removes saved source, findings, scores, jobs and related completion notifications; processing reviews cannot be deleted until they finish.
- Added known-secret pattern redaction before consented source is sent to OpenAI (private key blocks, common AWS/GitHub/OpenAI tokens, credential assignments and URL passwords).
- Added integration coverage for oversized UTF-8 payloads, deletion ownership and post-delete access, plus unit tests for the redaction patterns.

### Validation

- Backend database/unit suite: 17 passed. A parallel build/test run briefly hit Vitest's default 5-second timeout; the isolated rerun passed.
- Typecheck, lint, production build, FastAPI tests and Compose config validation pass.

## Current audit and verification checkpoint — 2026-12-31

### Completed in this checkpoint

- Added `docs/FEATURE_AUDIT.md`, mapping each of the original master prompt's 38 sections to source evidence and an honest implementation/verification status.
- Added mocked OpenAI client tests. They verify secret redaction before request construction, `store: false`, valid structured output, and rejection of malformed output.
- Added owner-scoped JSON and Markdown review export endpoints and export buttons alongside CSV; the report payloads do not include submitted source text.
- Added an authenticated `/api/v1/issues` listing endpoint with owner-scoped severity/status filters and bounded pagination, plus owner-only status transitions. Added an Issues page with status controls and frontend/database integration coverage.
- Added workspace create/list/detail/rename APIs. Workspace list/detail are scoped to owners and members; create records an OWNER membership; rename is limited to owners/maintainers. Added the Workspaces page for creating workspaces and viewing members/repositories.
- Added a Prisma workspace invitation model and migration `20261231150906_workspace_invitations`. Managers can send/list/revoke expiring invitations; acceptance requires the matching signed-in email and atomically claims the one-time token. SMTP delivery uses the configured email transport; when SMTP is absent in development, only the authorized manager receives a no-store manual invite link.
- Added workspace invite controls, manual-link display, signed-in acceptance UI and login return-to support for invitation URLs.
- Added `docs/GITHUB_SETUP.md`, `docs/SECURITY_AUDIT.md`, and `docs/DEPLOYMENT.md` with implemented boundaries and manual setup steps.
- Corrected architecture documentation: notifications are polled; Socket.IO is not present. The AI summary runs from the Node worker; Python currently runs Bandit.

### Fresh validation results

- Full suite against the patched lockfile: frontend 2 passed; backend 19 passed with database integration enabled; FastAPI 4 passed. Typecheck, lint, Prisma validate/generate/deploy, production builds and Compose configuration validation passed. Vite emitted a non-failing large-chunk warning (one 594.89 kB entry).
- After issue triage was added: frontend 3 and backend 19 tests passed; typecheck, lint and production builds passed. Vite still reports a 595.54 kB entry chunk warning.
- After workspace support was added: frontend 4 and backend 19 tests passed; typecheck, lint and production builds passed. Vite reports a 596.74 kB entry chunk warning.
- After workspace invitations were added: frontend 5 and backend 19 tests passed with the database integration suite enabled; Prisma schema/generation/deploy, typecheck, lint and production build passed. Vite reports a 597.07 kB entry chunk warning.
- The live HTTP journey verified service readiness, registration, protected dashboard, Redis/BullMQ processing for JavaScript, TypeScript and Python (1, 1 and 3 persisted findings), owner-scoped CSV/JSON/Markdown downloads, and review deletion.
- Node 24.3.0, npm 11.4.2 (CI/reproducible installs pin npm 11.21.3), Python 3.12.7 in the project venv, Git 2.50.0, Docker CLI 28.0.4 and Compose 2.34.0 are present.
- Docker CLI cannot connect to a running Docker daemon. Redis 8.12.2 was installed with Homebrew and started; `redis-cli ping` returned `PONG`. A disposable PostgreSQL 18.3 cluster under `/private/tmp` on port 55433 received all 8 migrations. It is separate from the existing Homebrew cluster and older process on port 55432. Playwright is absent.
- Fresh `npm audit` and `npm audit --omit=dev` both report 0 vulnerabilities after compatible `effect@3.22.1` / `mysql2@3.25.0` overrides and exact root anchors. Prisma 7.10.1 has exact old transitive pins, so `npm ls` marks the overrides invalid; `npm ci`, Prisma validation/generation/migration and the full suite pass with them. No Prisma major downgrade was made.
- Live `git ls-remote origin refs/heads/main` verified `2dcdc33676c7547e5bb78e90ea4ebeee654fcff7` before this checkpoint. GitHub Actions status has not been inspected.
- No `.env`, external credentials, nested untracked directory, Docker volumes, or user data were modified.

### Remaining work and blockers

- Install/start Docker Desktop to verify the full Compose graph and Mailpit container. Host PostgreSQL/Redis and the queue journey were verified separately.
- Add browser automation when Playwright is available, add Python lint/security scans and container builds to CI, and consider Semgrep alongside current ESLint/Bandit analyzers.
- Add workspace member role changes/removal and shared-repository authorization; then issue assignment/comments, PR diff analysis, AI assistant/test suggestions, PDF reports, analytics and remaining UI pages listed in `docs/FEATURE_AUDIT.md`.
- Add Playwright/E2E, Python lint, dependency/secret scanning and container builds to CI; verify a remote Actions run. GitHub/OpenAI/SMTP production credentials are not configured.

## Next actionable checkpoint

Commit and push verified workspace invitation lifecycle. Next, implement member role changes/removal and repository sharing authorization, then issue assignment/comments and the remaining audited features.
