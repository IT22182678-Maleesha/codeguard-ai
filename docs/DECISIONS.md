# Architecture decisions

## 2026-12-31: Start with a modular monolith

Keep account, workspace, review, reporting and GitHub domain logic in one Express service. Separate analysis into FastAPI because its Python analyzer ecosystem is a concrete language boundary. This keeps local operation and authorization straightforward while allowing worker/API scaling independently.

## 2026-12-31: Persist jobs in PostgreSQL and dispatch through Redis

`AnalysisJob` is durable application state; BullMQ is a delivery/execution mechanism. Job state and findings therefore remain queryable even if Redis is unavailable, and retry handling can be idempotent.

## 2026-12-31: Static analysis works without AI

AI is an optional provider. Analyzer results include their source and confidence, and AI findings are labeled as potential findings. This preserves a useful no-key local mode and makes provenance visible.

## 2026-12-31: No execution of submitted code

The analysis flow treats code as input data. Static tools run with controlled configurations in isolated workers; repository-provided plugins, scripts and configuration are not loaded.
