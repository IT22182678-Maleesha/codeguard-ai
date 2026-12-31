# Architecture

## Runtime shape

```mermaid
flowchart LR
  Browser[React + TypeScript frontend] -->|HTTPS /api/v1| API[Express API]
  API --> DB[(PostgreSQL)]
  API --> Queue[(Redis / BullMQ)]
  API --> Mail[SMTP / Mailpit]
  Worker[Analysis worker] --> Queue
  Worker --> Analyzer[FastAPI analysis service]
  Analyzer --> Static[Isolated static analyzers]
  Analyzer -. consent required .-> Model[Configurable AI provider]
  API --> GH[GitHub API / webhooks]
  Browser -. polling .-> API
```

The Express backend owns authentication, persistence, existing API contracts, integrations and job orchestration. Analysis workers consume durable job records and call the Python service over an authenticated internal interface. The Python service currently runs Bandit for Python; ESLint is run by the Node worker. Optional OpenAI summary/recommendation generation currently runs from the Node worker after explicit review consent. AI is optional; no API key means the deterministic path remains available. PostgreSQL is authoritative for account/session state and durable jobs; Redis is for queue delivery. The frontend polls review state; Socket.IO is not implemented. Compose runs a one-shot migration service before starting the API.

## Trust boundaries

- Browser requests are untrusted and validated at the API edge.
- Repository source, comments, documentation and analyzer output are untrusted data. They never define tool instructions or analyzer configuration.
- Repository code is analyzed as data, never executed. Analyzer workers should run non-root, with time, CPU, memory and filesystem limits; network access is disabled where feasible.
- Private source is sent to an external AI provider only after explicit user consent. Secret scanning/redaction runs before that boundary.
- Administrators manage platform metadata and jobs but receive no implicit repository-content permission.
- GitHub OAuth scopes and installation permissions are minimized; repository access is checked for every operation.

## Data flow

```mermaid
sequenceDiagram
  actor User
  participant UI as Frontend
  participant API as Express API
  participant DB as PostgreSQL
  participant Q as Redis/BullMQ
  participant W as Worker
  participant AI as Analysis service
  User->>UI: Submit source with consent/config
  UI->>API: POST /api/v1/reviews
  API->>API: Authenticate, authorize, validate, redact
  API->>DB: Store review and queued job
  API->>Q: Enqueue idempotent job
  API-->>UI: Review/job identifiers
  W->>Q: Claim job
  W->>AI: Analyze source as untrusted input
  AI-->>W: Validated normalized findings
  W->>DB: Persist findings and versioned score
  UI->>API: Poll for status
  API-->>UI: Status and authorized findings
```

## Initial deployment units

The API and worker are separate processes from one backend codebase. The frontend and FastAPI service are independent deployables. PostgreSQL and Redis are stateful infrastructure. CI and deployment details are added after runnable service checkpoints exist.
