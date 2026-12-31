# Contributing

CodeGuard AI is under active development. Contributions should keep the deterministic static path useful without external credentials and must preserve repository/source ownership boundaries.

## Local setup

Follow the [README setup](README.md). Copy `.env.example` to an untracked `.env`, configure local PostgreSQL and Redis, install the Python service requirements in `ai-service/.venv`, and apply Prisma migrations before starting services.

## Change workflow

1. Open an issue or describe the behavior and security boundary affected.
2. Make a focused change with meaningful tests. Do not add fake production data or placeholder-only pages.
3. Run `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, and `ai-service/.venv/bin/python -m pytest -q ai-service/tests` where relevant.
4. For DB changes, validate/generate Prisma and test migrations against a disposable development database. Never point migration tests at data you need to preserve.
5. Update `docs/PROGRESS.md` and the feature audit when implementation status changes.
6. Inspect the staged diff for credentials, `.env`, source dumps, generated builds and unrelated files.

Submitted source code is untrusted. Do not execute it or load its own analyzer plugins/configuration. Keep AI transmission opt-in and preserve safe failure behavior when providers are unavailable.
