# UNRET

A services marketplace connecting customers with independent professionals and service companies. It launches in Romania and is built to support more countries later.

```
apps/api      NestJS + Prisma + PostgreSQL. A modular monolith exposing a REST API (/api/v1) plus real-time updates (socket.io)
apps/web      Next.js 14 (App Router) + Tailwind. Public site, customer & professional dashboards, admin
apps/mobile   Expo (React Native) app for iOS and Android — see apps/mobile/README.md
packages/shared  Statuses, state machines, money helpers and matching weights shared by API, web and (later) mobile
```

## Try it (Docker, one command)

Install [Docker Desktop](https://www.docker.com/products/docker-desktop/), then from the project folder:

```bash
docker compose up --build
```

The first build takes a few minutes. When the log shows `UNRET API on http://localhost:4000`, open:

| What | Address |
|---|---|
| Website | http://localhost:3000 |
| Mobile app (same code as iOS/Android, running in the browser — use phone width or the browser's device mode) | http://localhost:8081 |
| API documentation | http://localhost:4000/api/docs |

Demo accounts (password `Unret-demo-2026!`): `ana.popescu@example.com` (customer), `ion.electric@example.com` (licensed electrician; in the app switch to professional mode under **Account**), `admin@unret.ro` (admin, website only). Other demo professionals are listed in `apps/api/prisma/seed.ts`.

Stop with `Ctrl+C`. `docker compose down -v` also deletes the database, so the next start begins with fresh demo data.

## Development setup

Requirements: Node 20+, pnpm 10. Start only the database and Redis with `docker compose up -d postgres redis` (or install PostgreSQL 16 and Redis 7 yourself; for Docker, also publish port 5432 in `docker-compose.yml`).

```bash
pnpm install
cp apps/api/.env.example apps/api/.env      # set real secrets outside development
pnpm --filter @unret/shared build
pnpm --filter @unret/api exec prisma migrate deploy
pnpm db:seed
pnpm --filter @unret/api dev                # http://localhost:4000/api/v1 (docs: /api/docs)
pnpm --filter @unret/web dev                # http://localhost:3000
pnpm --filter @unret/mobile dev             # Expo: iOS simulator, Android emulator or Expo Go
```

## What is implemented

| Area | Notes |
|---|---|
| Accounts | Email or phone sign-up; one account can act as customer and professional; JWT access tokens + rotating refresh tokens (reuse detection); TOTP two-factor authentication (`ADMIN_MFA_REQUIRED=true` enforces it for admin actions); GDPR data export and account deletion (anonymised) |
| Professional profiles | Individual or company; services with indicative prices; portfolio; languages; working area; visibility levels: HIDDEN (essentials missing) → LIMITED (receives matched requests) → PUBLIC (listed in search) |
| Verification | Separate badges for identity, business, qualification (tied to a specific service) and additional checks. Required checks can vary by category and by country. Documents are private, served through short-lived signed links, and every admin view is logged |
| Categories | Hierarchical; localized names (ro/en); per-country availability and requirements; managed in the admin interface with no app release needed |
| Requests | Draft → Published → Offers received → Offer accepted; plus Cancelled and Expired. The exact address is shown only to the professional who is hired |
| Matching | Steps follow PRD §20 and are explainable: every professional considered gets a recorded decision, a reason and a score breakdown. Requests go out to a first group of 10, and the group expands after 12 hours if fewer than 2 offers arrive. Nobody can pay to rank higher |
| Offers | Fixed price or estimate, materials, extra costs, proposed time and expiry. Revisions never overwrite earlier versions. Accepting checks the version the customer saw. Customers can request changes or decline |
| Jobs | The accepted offer becomes the agreement record. Changes to price, scope or schedule must be accepted by the other party, with full history kept. Completion needs both sides to confirm (it auto-completes 7 days after the professional confirms). Includes cancellations, disputes, a timeline, and assigning jobs to company team members |
| Calendar | Weekly hours, blocked periods, emergency availability, pausing new requests, open slots. The database itself prevents double booking (exclusion constraint) |
| Messaging & notifications | Conversations linked to requests or jobs, attachments, real-time delivery. In-app notifications plus email/push/SMS through a Redis queue (delivery is currently only logged), with per-user preferences; essential notifications cannot be turned off |
| Payments | Direct (recorded only) or online through a payment-provider interface (`MockPaymentProvider` in development). Records fees, payouts and refunds; card data is never stored |
| Reviews | Only the customer of a completed job can review, once per job, with four ratings. Professionals can reply; admins moderate |
| Admin | Statistics (PRD §26 metrics), users (suspend/reactivate), verification queue, categories, reports, disputes, review moderation, payments and refunds, discount codes, risk indicators, countries, audit log |
| Internationalisation | Money stored in integer minor units with a currency code; times in UTC with time zones for availability; country table; ro/en interface |

## Before going live

- **Try it online without a server:** GitHub runs it for you in a free Codespace (website and app links for your computer and phone); see [docs/try-it-online.md](docs/try-it-online.md).
- **Put it online and share it (simplest):** one command sets up the server, GitHub builds the Android app; see [docs/share-the-app.md](docs/share-the-app.md).
- **Beta test server:** a public site for testers with HTTPS and simulated payments, step by step in [docs/beta.md](docs/beta.md). The whole launch plan, with what the app does for it (feedback button, beta scorecard), is in [docs/beta-launch.md](docs/beta-launch.md).
- **Settings:** with `NODE_ENV=production` the API refuses to start with example secrets or simulated payments. See [docs/production.md](docs/production.md) for the full list.
- **Payments:** Stripe Connect is built in ([docs/payments.md](docs/payments.md)); it needs a live Stripe account.
- **Delivery channels:** email works through any SMTP service ([docs/email.md](docs/email.md)); SMS needs a provider account.
- **Database:** start from an empty database; in production the seed adds no demo accounts, only base data and your first administrator ([docs/production.md](docs/production.md#the-production-database)).
- **File storage and several servers:** files can go to S3-compatible storage, and with Redis the API can run on several servers ([docs/production.md](docs/production.md#files-and-running-more-than-one-api-server)).
- **Locations:** location is chosen from a built-in city list; a geocoding provider is needed for street-level accuracy.
- **Legal pages:** terms and privacy pages need legal review.
