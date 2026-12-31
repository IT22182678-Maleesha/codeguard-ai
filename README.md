# CodeGuard AI

An open source code review platform combining deterministic static analysis with optional, consent based AI review. The project is being built as a React frontend, a modular Express API and worker, a Python analysis service, PostgreSQL and Redis.

> Development status: authentication, account settings, the Monaco review editor, private review history, and asynchronous deterministic JavaScript/TypeScript/Python analysis are implemented. Compose runtime verification is blocked because Docker Desktop is not installed in the current environment. See [development progress](docs/PROGRESS.md).

## Why CodeGuard AI

Code review tools can surface issues early, but AI findings need clear provenance and private source needs careful handling. CodeGuard AI is designed to combine reproducible static findings with optional contextual analysis, preserve finding history, and keep repository authorization explicit.

## Current foundation

- Registration, login, email verification, password reset and revocable sessions.
- Protected account settings and a dashboard with per-user database-backed counts.
- Monaco editor submission for JavaScript, TypeScript and Python files up to 100 KB.
- Owner-scoped review history and detail pages, queued status polling, cancellation, findings and quality scores.
- Completion notifications and owner-scoped CSV findings reports.
- BullMQ worker with platform-controlled ESLint rules and a separate FastAPI/Bandit analyzer. Submitted code is analyzed as data and is not executed.
- PostgreSQL schema and applied development migrations, Redis readiness integration, and route-level UI code splitting.

The per-review opt-in AI path redacts common secret patterns before sending code, and GitHub OAuth/repository linking are implemented. Neither external integration has been exercised against live credentials here. GitHub pull request automation, teams, richer reports and deployment automation remain in progress; see [progress](docs/PROGRESS.md).

The GitHub Actions CI workflow validates the Prisma schema and migrations, runs type, lint, build and test checks against PostgreSQL and Redis services, and checks the Compose configuration.

## Technology

React, TypeScript, Vite, Tailwind, Express, Prisma, PostgreSQL, Redis/BullMQ, FastAPI, ESLint, Bandit, Semgrep, Docker Compose and GitHub Actions.

## Architecture

See [architecture and trust boundaries](docs/ARCHITECTURE.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md) and [decisions](docs/DECISIONS.md).

```mermaid
flowchart LR
  UI[React frontend] --> API[Express API]
  API --> PG[(PostgreSQL)]
  API --> R[(Redis / BullMQ)]
  R --> W[Analysis worker]
  W --> PY[FastAPI analysis service]
  PY --> S[Static analyzers]
  PY -. opt-in .-> AI[AI provider]
```

## Local development

Requirements: Node.js 24 or newer, npm 11.21.3, Python 3.11 or newer, and Docker Desktop with Compose. Copy the example environment file and replace the local database/password and signing-secret placeholders before starting the stack. The repository pins npm 11.21.3 because the machine's initial npm 11.4.2 crashed while resolving the full workspace dependency tree.

```sh
cp .env.example .env
docker compose up --build
```

For running app processes directly on the host:

```sh
npx --yes npm@11.21.3 install
npm rebuild prisma @prisma/engines esbuild bcrypt
python3 -m venv ai-service/.venv
ai-service/.venv/bin/python -m pip install -r ai-service/requirements.txt
npm run infra:up
npm run db:generate
npm run db:deploy --workspace @codeguard/backend
npm run dev
```

The development command starts the Vite frontend on port 5173, Express API on port 4000, and FastAPI service on port 8000. The frontend proxies API requests to the backend. PostgreSQL and Redis use ports 5432 and 6379. In the current managed development environment Docker Desktop is unavailable; a temporary host PostgreSQL cluster was used to verify the migration. Compose runtime startup remains unverified here.

To run checks:

```sh
npm run typecheck
npm run lint
npm test
ai-service/.venv/bin/python -m pytest -q ai-service/tests
```

Database-backed authentication integration tests run when `TEST_DATABASE_URL` is set. For normal Docker-backed tests export the database URL first:

```sh
export DATABASE_URL="postgresql://codeguard:your-local-password@localhost:5432/codeguard?schema=public"
TEST_DATABASE_URL="$DATABASE_URL" npm test
```

The Compose stack applies pending Prisma migrations before the API starts. Mailpit captures local verification and password-reset messages at `http://localhost:8025` (SMTP on port 1025). Compose requires email verification; direct development mode defaults it off unless `EMAIL_VERIFICATION_REQUIRED=true` is set. Review processing requires Redis and the analysis worker. JavaScript/TypeScript run through backend ESLint rules; Python is sent to the FastAPI service for Bandit analysis. AI review is off by default. Add `OPENAI_API_KEY` to the untracked `.env` to enable the per-review checkbox; source is sent only for a review where the user explicitly opts in.

GitHub connection is optional. Configure `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, the matching `GITHUB_CALLBACK_URL`, and `TOKEN_ENCRYPTION_KEY` (generate with `openssl rand -base64 32`) in `.env`. The repository screen explains the requested OAuth scope before redirecting to GitHub. Access and refresh tokens are encrypted with AES-256-GCM before persistence, with refresh-on-use for expiring tokens. `GITHUB_WEBHOOK_SECRET` enables signed webhook receipt; it must match the secret configured in GitHub. Verified delivery metadata is stored idempotently.

Inspect service health at `/health/live`, `/health/ready`, and `http://localhost:8000/health/ready` for the Python service. API readiness requires PostgreSQL and Redis. AI calls are not required for local static-mode startup.

To inspect the rendered Compose configuration without starting containers:

```sh
docker compose --env-file .env.example config
```

The local example database credentials are placeholders. Replace them and keep `.env` untracked.

```sh
docker compose ps
```

Starting services requires Docker Desktop to be running.

## Repository layout

```text
frontend/          React/Vite dashboard, auth, Monaco editor and review results
backend/           Express API, Prisma schema/migrations, session auth and worker
ai-service/        FastAPI analysis service and Bandit integration
docs/              Architecture, decisions, plan and progress
docker-compose.yml Local app, PostgreSQL, Redis and Mailpit graph
```

## Security and privacy

Passwords are bcrypt hashed; access tokens are short lived and refresh tokens use an HttpOnly, SameSite cookie with hashed server-side session records and one-time rotation. API auth attempts are rate limited. Production startup requires explicit signing secrets. Submitted source is treated as untrusted data and is not executed, is limited to 100 KB of UTF-8, and can be permanently deleted by its owner. AI analysis is optional and private repository code is not sent to an external provider without explicit per-review consent. Findings are potential issues, not proof that code is secure or insecure. The schema and development migrations were validated and applied to temporary local PostgreSQL 18; PostgreSQL 17 Compose runtime could not be exercised because Docker Desktop is not installed in this environment.

## License and contribution

License and contribution guidance will be added in a later documentation checkpoint. Until then, please open an issue to discuss substantial changes.
