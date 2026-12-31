# Security audit

Date: 2026-12-31. Scope: this source checkout, dependency tree available locally, and the reported Prisma-related npm findings. This is an implementation review, not a penetration test or proof of security.

## Dependency findings

Fresh `npm audit` on 2026-12-31 reported four high-severity entries in the production graph. npm counts the vulnerable leaf, the parent package, and Prisma's aggregate finding separately; there are two underlying advisories:

| Package | Installed path/version | Finding and exposure | Action |
|---|---|---|---|
| `effect` | `@prisma/config@7.10.1` previously resolved 3.20.0; lock now resolves 3.22.1 | GHSA-7589-6fvf-x4pw affects versions through 3.22.0. Its vulnerable `Schema.TemplateLiteral` behavior can cause regex denial of service for certain non-matching attacker-controlled strings. The project uses Zod for request validation and does not directly call Effect schemas; Prisma config is developer-controlled. | Added a root override and exact development dependency anchor at 3.22.1. `npm ci`, Prisma validation/generation/migration, app tests and both audits are rerun in this checkpoint. Prisma config still declares exact 3.20.0, so `npm ls` reports the intentional override as `invalid`; remove it when Prisma updates its pin. |
| `mysql2` | `prisma@7.10.1` previously resolved 3.24.4; lock now resolves 3.25.0 | GHSA-f763-mv98-7rv9 affects through 3.24.6 under MySQL `NO_BACKSLASH_ESCAPES` SQL mode; patched at 3.25.0. This app configures PostgreSQL and uses Prisma's PostgreSQL adapter, so this MySQL path is not used by normal app queries. The package remains in the Prisma CLI dependency tree. | Added a root override and exact development dependency anchor at 3.25.0. Prisma still declares its older exact version; remove the override after Prisma updates that pin. |
| `deepmerge-ts` | `@prisma/config@7.10.1 → deepmerge-ts@8.0.2` | Current installed version is at/above the reported fixed 8.0.0 version for GHSA-ggr8-5vv4-36mx. | No change indicated; both fresh npm audits report zero vulnerabilities. |

References: [Effect advisory GHSA-7589-6fvf-x4pw](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw), [mysql2 advisory GHSA-f763-mv98-7rv9](https://github.com/advisories/GHSA-f763-mv98-7rv9), [Prisma tracking issue for Prisma 7 transitive dependencies](https://github.com/prisma/orm/issues/30295). Advisory data can change; rerun `npm audit` when registry access is available.

Do not use `npm audit fix --force`: npm suggests downgrading Prisma to 6.19.3. Instead, compatible transitive patches were locked while retaining Prisma 7.10.1. `npm ls` warns that these overrides differ from Prisma's exact pins; the changes are intentional and require regression validation.

## Application controls found

- Passwords use bcrypt; refresh credentials are hashed, rotated, and checked for active sessions.
- Route inputs use Zod, API security headers use Helmet, and rate limits are configured.
- Repository/review/report access has ownership checks; GitHub tokens use AES-GCM storage and webhook bodies use HMAC verification.
- AI transmission is opt-in per review, uses provider storage disabled, has a timeout/retry bound, validates structured response data, and redacts common secret patterns before sending.
- Submitted code is not executed; JS/TS use platform ESLint configuration and Python is sent to Bandit.
- Source submission has a UTF-8 byte limit and owner deletion removes related review data.

## Remaining material risks

- Workspace membership exists in the schema, but broad role and workspace authorization workflows are not implemented.
- No general audit log, CSRF token flow, configurable source retention policy, dependency scanning/secret scanning CI, or production threat-model verification.
- Analyzers do not yet have the full OS-level resource, filesystem and network isolation requested by the master prompt.
- No live runtime or browser end-to-end security verification was possible because Docker Engine is unavailable and Redis is absent.
- GitHub and OpenAI live integration behavior is unverified; no credentials were read or used.

## Recheck commands

```sh
npm audit
npm ls effect mysql2 deepmerge-ts --all
npm run typecheck && npm run lint && npm test && npm run build
```

Both npm audits report zero vulnerabilities after the transitive patches were locked. The overrides should remain only while Prisma's exact pins remain vulnerable; recheck upstream and remove them when those pins are updated.
