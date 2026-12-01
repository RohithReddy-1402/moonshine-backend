# Moonshine Backend

REST API for The Little Cozy Moonshine storefront and admin panel. NestJS 11, PostgreSQL 16 (Prisma), Redis 7 (BullMQ, rate limits, OTP), Swagger.

Architecture, API catalogue and scaling plan: see the "Moonshine Backend — Architecture & Build Plan" doc.

## Quick start

```bash
cp .env.example .env
docker compose up -d --wait postgres redis
npm install
npx prisma migrate deploy
npm run seed
npm run start:dev
```

- API: http://localhost:4000/api/v1
- Swagger UI: http://localhost:4000/docs (JSON at `/docs-json`)
- Health: `/health/live`, `/health/ready`; Prometheus: `/metrics`

If ports 5432 or 6379 are taken, set `POSTGRES_PORT` / `REDIS_PORT` in `.env` (for example 55432 / 56379) and use the same ports in `DATABASE_URL` / `REDIS_URL`; Docker Compose reads them from `.env`.

The seed creates the owner from `ADMIN_EMAIL` / `ADMIN_PASSWORD` and loads the catalogue from `prisma/seed-data/catalog.json`. To migrate a production `db.json` (orders and messages included): `SEED_SOURCE=/path/to/db.json npm run seed`.

## Running in containers

```bash
docker compose --profile app up --build
```

Runs migrations once, then `api` (HTTP) and `worker` (queues) from the same image. `APP_ROLE=all` runs both in one process, which is the default for local development.

## Scripts

| Script | What it does |
| --- | --- |
| `npm run start:dev` | Watch mode |
| `npm run build` / `npm start` | Compile to `dist/` and run |
| `npm run start:worker` | Queue worker only |
| `npm run lint` / `npm run typecheck` | ESLint / `tsc --noEmit` |
| `npm test` | Unit tests |
| `npm run test:e2e:prepare` | Create, migrate and seed the separate `<db>_test` database (non-destructive) |
| `npm run test:e2e` | End-to-end tests; always run against `<db>_test`, never the dev database |
| `npm run prisma:migrate` | Create a migration in development |
| `npm run prisma:deploy` | Apply migrations (CI / release step) |
| `npm run seed` | Owner account + catalogue |
| `npm run openapi:export` | Write `openapi.json` for client generation |

## Layout

```text
src/
  config/          env schema validated at boot
  common/          guards, filters, interceptors, decorators, DTO helpers, utils
  infrastructure/  prisma, redis, queues, mail, storage, razorpay, audit
  modules/         auth, customers, categories, products, discounts, checkout,
                   orders, payments, reviews, contact, uploads, settings,
                   analytics, notifications, admin-users, health
prisma/            schema, migrations, seed
test/              e2e specs
```

## Conventions

- Responses: `{ success: true, data, meta? }`; errors: `{ success: false, error: { code, message, details? }, requestId }`.
- Every route needs auth unless marked `@Public()`. Admin routes use `@AdminOnly(...roles)`, customer routes `@CustomerOnly()`.
- Money is stored in paise and returned in rupees.
- Unknown request fields are rejected (`forbidNonWhitelisted`).
