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

React, TypeScript, Vite, Tailwind, Express, Prisma, PostgreSQL, Redis/BullMQ, FastAPI, ESLint, Bandit, Docker Compose and GitHub Actions.

## Architecture

See [architecture and trust boundaries](docs/ARCHITECTURE.md), [implementation plan](docs/IMPLEMENTATION_PLAN.md) and [decisions](docs/DECISIONS.md).
See the [feature audit](docs/FEATURE_AUDIT.md), [GitHub setup](docs/GITHUB_SETUP.md), [security audit](docs/SECURITY_AUDIT.md), and [deployment preparation](docs/DEPLOYMENT.md). Contribution and security reporting guidance are in [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md).

```mermaid
flowchart LR
  UI[React frontend] --> API[Express API]
  API --> PG[(PostgreSQL)]
  API --> R[(Redis / BullMQ)]
  R --> W[Analysis worker]
  W --> PY[FastAPI analysis service]
  PY --> B[Bandit]
  W --> E[ESLint]
  W -. opt-in .-> AI[OpenAI structured review]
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

The development command starts the Vite frontend on port 5173, Express API on port 4000, and FastAPI service on port 8000. Start the BullMQ worker separately with `npm run dev:worker`. The frontend proxies API requests to the backend. PostgreSQL and Redis use ports 5432 and 6379. On the machine used for this audit, Docker CLI exists but Docker Desktop/the daemon is unavailable; PostgreSQL is installed but stopped and Redis is not installed. Full runtime startup remains unverified.

If Docker Desktop is missing, download the Mac installer from [Docker's official guide](https://docs.docker.com/desktop/setup/install/mac-install/), open the DMG, drag Docker to Applications, start Docker from Applications, accept the terms shown by Docker, and wait for the engine to finish starting. In Terminal run `docker info` and `docker compose version`; then from this checkout run `docker compose up --build` and inspect `docker compose ps`. If `docker info` cannot connect to the daemon, Docker Desktop is not ready. Docker Desktop subscription terms depend on organization size and use; check Docker's current terms before installing for work use.

For a host-service alternative, install/start PostgreSQL 17+ and Redis 7+, set `DATABASE_URL` and `REDIS_URL` in `.env`, then apply migrations and start app processes:

```sh
npm run db:validate
npm run db:generate
npm run db:deploy
npm run dev
npm run dev:worker
```

The configured PostgreSQL and Redis URLs must be reachable before the backend and worker start. This machine's PostgreSQL 18 service reported an error, so the host-service alternative was not verified.

To run checks:

```sh
npm run typecheck
npm run lint
npm test
ai-service/.venv/bin/python -m pytest -q ai-service/tests
```

There is currently no Playwright end-to-end project. Backend database integration tests are skipped unless `TEST_DATABASE_URL` points to a disposable test database.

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

## API and known limitations

The API is versioned under `/api/v1`. Current route groups include auth, users, analysis/reviews, GitHub, notifications and reports. OpenAPI/Swagger docs and an importable Postman collection are not yet available. The [feature audit](docs/FEATURE_AUDIT.md) lists the remaining partial and missing requirements.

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

CodeGuard AI is licensed under the MIT License; see [LICENSE](LICENSE). Contributions follow [CONTRIBUTING.md](CONTRIBUTING.md).
