# CodeGuard AI

An open source code review platform combining deterministic static analysis with optional, consent based AI review. The project is being built as a React frontend, a modular Express API and worker, a Python analysis service, PostgreSQL and Redis.

> Development status: foundation work is underway. The application services and review flow are not implemented yet. See [development progress](docs/PROGRESS.md).

## Why CodeGuard AI

Code review tools can surface issues early, but AI findings need clear provenance and private source needs careful handling. CodeGuard AI is designed to combine reproducible static findings with optional contextual analysis, preserve finding history, and keep repository authorization explicit.

## Planned features

- Code submission and review history for JavaScript, TypeScript and Python.
- Static analysis that works without paid API access.
- Optional AI explanations and remediation suggestions after user consent.
- Workspace-scoped repository and issue access.
- Pull request review, team workflows, reports and quality trends.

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

## Local foundation services

Requirements: Docker with Compose, Node.js 20.19 or newer, and Python 3.11 or newer. The currently implemented Compose file starts only PostgreSQL and Redis; application containers will be added with their service checkpoints.

```sh
cp .env.example .env
docker compose up -d postgres redis
docker compose ps
```

The example database credentials are for local development only. Replace all secret placeholders before running application services. Do not commit `.env`.

## Repository layout

```text
backend/prisma/   Initial relational data model
docs/             Architecture, decisions, plan and progress
docker-compose.yml Local PostgreSQL and Redis
```

## Security and privacy

Submitted source is treated as untrusted data and is not executed. AI analysis is optional and private repository code must not be sent to an external provider without explicit consent. Findings are potential issues, not proof that code is secure or insecure. The initial schema is a foundation and has not yet been migrated or validated against a running database.

## License and contribution

License and contribution guidance will be added in a later documentation checkpoint. Until then, please open an issue to discuss substantial changes.
