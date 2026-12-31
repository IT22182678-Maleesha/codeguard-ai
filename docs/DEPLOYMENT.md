# Deployment preparation

The application is not deployed or validated on a hosted provider. This guide records the process shape; choose providers and verify their current runtime limits/pricing before provisioning. No hosted resources are created by this project workflow.

## Service layout

- Frontend: static Vite build, suitable for Vercel or another static host.
- Backend API: Node 24 service built from the backend workspace.
- Analysis worker: separate long-running process using the backend image and `npm run worker --workspace @codeguard/backend`.
- AI service: Python 3.11+ FastAPI service.
- PostgreSQL and Redis: managed services with private network access from API and worker.
- SMTP: production mail provider for verification and password reset.

## Build and start commands

```sh
npm ci
npm rebuild prisma @prisma/engines esbuild bcrypt
npm run db:generate
npm run build
npm run db:deploy --workspace @codeguard/backend
npm run start --workspace @codeguard/backend
npm run worker --workspace @codeguard/backend
```

For the AI service, install `ai-service/requirements.txt` and start `uvicorn app.main:app --host 0.0.0.0 --port 8000` from `ai-service`. The frontend build output is `frontend/dist`; configure the static host to rewrite SPA routes to `index.html` and `/api` to the backend origin. Check the actual Docker and package scripts before adapting provider-specific build settings.

## Required production configuration

Set strong unique values for `DATABASE_URL`, `REDIS_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `INTERNAL_SERVICE_TOKEN`, and `TOKEN_ENCRYPTION_KEY`. Configure `FRONTEND_URL`, backend/API origin and AI service URL to exact HTTPS origins. Set SMTP host/port/credentials and require email verification. Add GitHub OAuth values only if GitHub integration is enabled; register the exact HTTPS callback and webhook URL. Add `OPENAI_API_KEY` only if users will have the optional AI path; never expose it in frontend build variables.

Use TLS, private networking, managed backups, a separate worker deployment, least-privilege database credentials and a non-root runtime. Run Prisma migrations once per release before serving traffic. Configure CORS for the exact frontend origin. Health probes should use `/health/live` and `/health/ready`; readiness requires database and Redis access.

The current Compose configuration is development-oriented and includes local Mailpit. It does not replace provider-specific production infrastructure policy. Resource limits, isolation, backups, observability and scaling must be configured and exercised before production use.

No cost estimate is provided: prices, free tiers, regions and included quotas vary over time and by provider. Confirm current provider pricing and limits before creating services.
