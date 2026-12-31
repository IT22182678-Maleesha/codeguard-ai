# Implementation plan

CodeGuard AI will be delivered as a runnable MVP first, then expanded in independently verifiable checkpoints. The API is a modular monolith; the Python service owns analyzer orchestration and optional AI calls. PostgreSQL is the source of truth, while Redis supports queueing and short-lived coordination.

## Phase checkpoints

1. **Foundation:** repository conventions, service boundaries, local infrastructure, initial data model and development documentation.
2. **Identity:** registration/login, sessions, authorization, account lifecycle.
3. **Frontend shell:** authenticated layout, navigation, dashboard, code editor.
4. **Analysis pipeline:** submissions, queue/worker, deterministic JavaScript/TypeScript and Python analysis.
5. **Review experience:** optional AI analysis, score calculation, finding triage and review history.
6. **GitHub:** OAuth, authorized repositories, pull request diff analysis and verified webhooks.
7. **Collaboration:** workspaces, issue assignment, notifications, reports and assistant.
8. **Hardening:** security, performance and broader automated coverage.
9. **Delivery:** CI, deployment guidance and complete operator documentation.

Each checkpoint records what ran and what remains in `docs/PROGRESS.md`. External integrations remain configurable and must be explicitly marked unverified when credentials are unavailable.

## Phase 1 acceptance

- Clear application and trust boundaries are documented.
- Local PostgreSQL and Redis have a minimal Compose configuration.
- Environment examples contain no live credentials and ignore rules protect local secrets.
- Initial Prisma data model represents identity, workspaces, repositories, reviews, issues and jobs.
- Follow-on implementation order is documented.
