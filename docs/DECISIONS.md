# Architecture decisions

## 2026-12-31: Start with a modular monolith

Keep account, workspace, review, reporting and GitHub domain logic in one Express service. Separate analysis into FastAPI because its Python analyzer ecosystem is a concrete language boundary. This keeps local operation and authorization straightforward while allowing worker/API scaling independently.

## 2026-12-31: Persist jobs in PostgreSQL and dispatch through Redis

`AnalysisJob` is durable application state; BullMQ is a delivery/execution mechanism. Job state and findings therefore remain queryable even if Redis is unavailable, and retry handling can be idempotent.

## 2026-12-31: Static analysis works without AI

AI is an optional provider. Analyzer results include their source and confidence, and AI findings are labeled as potential findings. This preserves a useful no-key local mode and makes provenance visible.

## 2026-12-31: No execution of submitted code

The analysis flow treats code as input data. Static tools run with controlled configurations in isolated workers; repository-provided plugins, scripts and configuration are not loaded.

## 2026-12-31: Use Prisma 7 on the current Node runtime

The available Node.js is 24.3.0. Prisma 8 requires Node 24.11 or newer, so this workspace uses Prisma 7.10.1 and its generated TypeScript client with the PostgreSQL driver adapter. The current Prisma 7 dependency tree has high-severity audit findings; no forced major downgrade is applied.

## 2026-12-31: Refresh sessions are server-revocable

Refresh JWTs are stored only as SHA-256 hashes in PostgreSQL, rotated once, and tied to access tokens. Every authenticated request checks that its session is active, so logout, password reset, or explicit session revocation also invalidates its access token immediately.

## 2026-12-31: Email verification is environment-specific

Production requires email verification and an SMTP host. Docker Compose uses Mailpit for local capture. Direct development can turn verification off to support a no-mail fallback; verification and reset endpoints remain available for integration testing and later production configuration.
