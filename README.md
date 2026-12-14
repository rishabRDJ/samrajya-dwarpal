# Dwarpal

Identity and access service for **Project Samrajya**, a paper-trading system built on live market data from the Fyers API.

Dwarpal is the only Samrajya service that handles identity and secrets. It registers users, issues and rotates session tokens, manages admin roles, and (in progress) runs the daily Fyers OAuth login and stores the Fyers access token encrypted, so the trading engine can fetch it at market open.

| Service                                                | Role                                               | Stack             |
| ------------------------------------------------------ | -------------------------------------------------- | ----------------- |
| [Darbar](https://github.com/rishabRDJ/samrajya-darbar) | Dashboard (web UI)                                 | Next.js on Vercel |
| **Dwarpal** (this repo)                                | Identity, sessions, Fyers token                    | NestJS on Render  |
| Diwan                                                  | Trading engine: live ticks, strategy, paper ledger | Python (FastAPI)  |
| Mantri                                                 | AI coach and trade memory                          | Python (FastAPI)  |

## Stack

- **NestJS 12**, TypeScript, ES modules
- **TypeORM** with **MySQL 8** (Aiven in preview and production, Docker locally)
- **argon2** password hashing, **JWT** access tokens, rotating refresh tokens
- **nestjs-pino** structured JSON logging
- **Jest** unit and e2e tests, **GitHub Actions** CI

## Features

- Registration with username, email and optional phone; live availability check
- Login with email or username; 15-minute access token plus a refresh token
- Refresh-token rotation with reuse detection: replaying an old token revokes every session
- Self-service profile update and password change (other sessions are logged out)
- Admin user management: paginated list, role changes, soft delete and restore
- Safety rules enforced in the database: admins cannot change their own role or delete themselves, and the last active admin can never be removed, even under concurrent requests
- Role and deleted status checked against the database on every protected request, so a demotion or deletion takes effect immediately
- Rate limiting on login, registration and password change
- Fyers OAuth login with AES-256-GCM token storage and an internal token endpoint for Diwan _(in progress)_

## API

All routes are versioned under `/v1`, except `/` and `/health`.

| Method | Path                          | Access                         |
| ------ | ----------------------------- | ------------------------------ |
| POST   | `/v1/auth/register`           | Public                         |
| GET    | `/v1/auth/availability`       | Public                         |
| POST   | `/v1/auth/login`              | Public                         |
| POST   | `/v1/auth/refresh`            | Public (refresh token in body) |
| POST   | `/v1/auth/logout`             | Public (refresh token in body) |
| GET    | `/v1/users/me`                | Logged-in user                 |
| PATCH  | `/v1/users/me`                | Logged-in user                 |
| POST   | `/v1/users/me/password`       | Logged-in user                 |
| GET    | `/v1/admin/users`             | Admin                          |
| PATCH  | `/v1/admin/users/:id/role`    | Admin                          |
| DELETE | `/v1/admin/users/:id`         | Admin                          |
| PATCH  | `/v1/admin/users/:id/restore` | Admin                          |
| GET    | `/health`                     | Public                         |

### API documentation

1. **`docs/openapi.yml`**: the committed OpenAPI 3.0 contract. Regenerate it with `npm run openapi:dump` whenever a controller, DTO or `@ApiResponse` changes.
2. **`GET /docs`**: Swagger UI served by the running app. In production, "Try it out" is disabled; use the preview environment to call endpoints from the page.
3. **`GET /docs-json`**: the raw spec served live by the app. If it disagrees with `docs/openapi.yml`, the live spec is correct and the committed file needs regenerating.

## Run locally

**Prerequisites:** Node.js 20, Docker (for MySQL 8).

```bash
# 1. Start MySQL (docker-compose.yml lives in the Samrajya root folder)
docker compose up -d

# 2. Configure the environment
cp .env.example .env          # then fill in the values

# 3. Install, create the schema, start
npm ci
npm run migration:up
npm run start:dev
```

The app listens on `http://localhost:3000` by default; Swagger UI is at `http://localhost:3000/docs`.

**First admin:** register through the API, then promote the account with SQL, run as that environment's own MySQL user:

```sql
UPDATE users SET role = 'admin' WHERE emailAddress = 'you@example.com' AND deletedAt IS NULL;
```

## Environment variables

Every variable is validated at startup; the app refuses to start if one is missing or malformed. Real values live only in the Render environment groups and your local `.env`; `.env.example` holds placeholders.

| Variable                                                  | Required | Description                                                              |
| --------------------------------------------------------- | -------- | ------------------------------------------------------------------------ |
| `PORT`                                                    | No       | HTTP port (default `3000`; Render sets it)                               |
| `APP_ENV`                                                 | Yes      | `local`, `preview` or `production`; appears on every log line            |
| `LOG_LEVEL`                                               | No       | `fatal`, `error`, `warn`, `info` (default), `debug`, `trace` or `silent` |
| `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` | Yes      | MySQL connection; each environment has its own database and user         |
| `JWT_ACCESS_SECRET`                                       | Yes      | Secret for signing access tokens, at least 32 characters                 |
| `JWT_ACCESS_EXPIRES_IN`                                   | Yes      | Access token lifetime, e.g. `15m`                                        |
| `REFRESH_TOKEN_TTL_DAYS`                                  | Yes      | Refresh token lifetime in days, e.g. `7`                                 |

Added with the Fyers OAuth work: `ENCRYPTION_KEY`, `FYERS_APP_ID`, `FYERS_SECRET`, `FYERS_REDIRECT_URI`, `DARBAR_APP_URL`, `SYSTEM_API_KEY`.

## Scripts

| Script                                                       | What it does                               |
| ------------------------------------------------------------ | ------------------------------------------ |
| `npm run start:dev`                                          | Start with file watching                   |
| `npm run build` / `npm run start:prod`                       | Compile to `dist/` and run it              |
| `npm run lint:ci`                                            | ESLint, as run in CI                       |
| `npm test`                                                   | Unit tests                                 |
| `npm run test:e2e`                                           | End-to-end tests against MySQL             |
| `npm run test:coverage:all`                                  | Unit and e2e tests with merged coverage    |
| `npm run migration:generate -- src/migrations/<Name>`        | Generate a migration from entity changes   |
| `npm run migration:up` / `migration:down` / `migration:show` | Apply, revert the last, or list migrations |
| `npm run openapi:dump`                                       | Regenerate `docs/openapi.yml`              |

## Database and migrations

- `synchronize` is off everywhere; every schema change is a TypeORM migration in `src/migrations`.
- Tables: `users` (soft delete through `deletedAt`, audit column `lastUpdatedBy`) and `refresh_tokens` (only SHA-256 hashes of tokens are stored).
- Conventions: camelCase columns, UUID primary keys, `DATETIME(6)` in UTC, and named constraints (`UQ_`, `IDX_`, `FK_` + table + column).
- CI applies every migration to an empty MySQL 8 with `sql_require_primary_key` on (as Aiven enforces), fails if entities and migrations have drifted, then reverts the last migration and re-applies it.

## Testing and CI

Every pull request runs four required checks: **Lint**, **Tests** (unit and e2e against a MySQL service container, with merged coverage), **Build** and **Migrations**. Pull requests into `production` also run **Source branch**, which only allows merges from `main`.

The e2e suite includes a concurrency test (two admins demoting each other at the same moment) and a stress test (two admins deleting eight users at once); both must leave exactly one admin and never return a 500.

## Branching and deployment

```
feature branch ──PR, squash──▶ main ──PR, merge commit──▶ production
                               │                          │
                        Render preview              Render production
```

- `main` and `production` are protected: no direct pushes, no deletion, required checks must pass.
- Changes reach production only after they work on `main` in the preview environment.

## Logging

One JSON object per line through nestjs-pino. Every line carries `service`, `env`, `level`, `time`, and, inside a request, `reqId`. Business events also carry `context` (`ClassName.method`) and `event`, named `domain.action.outcome`, for example `auth.login.failed` or `admin.role.changed`.

- **Request IDs:** an incoming `x-request-id` matching `^[A-Za-z0-9-]{8,64}$` is reused; otherwise a UUID is generated. The ID is returned in the `x-request-id` response header and attached to every log line for that request, so logs can be followed across services.
- **Redaction:** the `authorization` and `cookie` headers, `set-cookie`, and fields named `password`, `currentPassword`, `newPassword`, `passwordHash`, `refreshToken`, `accessToken` and `tokenHash` are replaced with `[REDACTED]`.
- **Never logged:** request and response bodies, and URL query strings (so `/v1/auth/availability?emailAddress=…` does not leak an email).
- **No `reqId`:** lines from startup and migrations have none, by design.
- **Local output:** with `APP_ENV=local`, lines are pretty-printed; preview and production emit raw JSON.
  Event domains: `auth.*` (login, register, refresh, logout), `user.*` (profile, password), `admin.*` (list, role, delete, restore). The exact fields per event are in `src/auth`, `src/users` and `src/admin`.
