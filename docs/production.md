# Running UNRET in production

With `NODE_ENV=production` the API checks its settings when it starts. If something would put money or
personal data at risk, **it refuses to start** and prints the list of settings to fix.

## Required (the API will not start without them)

| Setting | What to put |
| --- | --- |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `FILE_SIGNING_SECRET` | Three **different** random values, at least 32 characters each: `openssl rand -hex 32` |
| `DATA_ENCRYPTION_KEY` | 32 bytes, `openssl rand -hex 32`. Encrypts IBANs. Generate it **once** and never change it, or saved IBANs can no longer be read. |
| `PAYMENT_PROVIDER` | `stripe`, with `STRIPE_SECRET_KEY` (see [payments.md](payments.md)). `mock` (simulated payments) is refused: anyone could mark a job as paid. |
| `WEB_ORIGIN`, `PUBLIC_WEB_URL` | The public website address, e.g. `https://unret.ro` (used in email links). |
| `PUBLIC_API_URL` | The public API address, e.g. `https://api.unret.ro` (used in document links). |

Example values from `.env.example` or `docker-compose.yml` (`change-me…`, `demo-…`) are refused.

## Recommended (the API starts, with a warning)

- `STRIPE_WEBHOOK_SECRET`: payments are confirmed faster.
- `SMTP_*`: without it nobody receives emails ([email.md](email.md)).
- `SMS_PROVIDER`: without it phone numbers are not confirmed.

## Administrators sign in with two-factor authentication

In production every administrator page needs a code from an authenticator app (Google Authenticator, Microsoft
Authenticator, 1Password…). After the first sign-in, open **Settings → Two-step sign-in**, scan the QR code (or add a passkey),
then sign out and sign in again with the code. `ADMIN_MFA_REQUIRED=false` turns this off (not recommended).

## Two-step sign-in and passkeys

Anyone can turn on **two-step sign-in** in Settings: after the password, a 6-digit code from an authenticator app
(Google Authenticator, Microsoft Authenticator, 1Password...). Ten one-time backup codes are shown when it is turned on.
The app secret is stored encrypted with `DATA_ENCRYPTION_KEY` (keep that key stable), and each code works only once.
If someone loses both their phone and their backup codes, an administrator can turn it off from the user's admin page
after checking who they are.

**Passkeys** (Settings → Passkeys) let people sign in with their fingerprint, face or screen lock. A passkey sign-in counts
as two-step sign-in, also for administrators. Passkeys belong to the website's domain, taken from `PUBLIC_WEB_URL`:

- `PASSKEY_RP_ID=unret.ro` makes one passkey work on `unret.ro` and every sub-domain (`www.`, `beta.`). Set it before people
  start adding passkeys: changing it later makes existing passkeys stop working.
- `PASSKEY_EXTRA_ORIGINS` lists other addresses allowed to use them (comma-separated), for the phone apps later.

Everyone gets an email when two-step sign-in is turned on or off, backup codes are renewed, or a passkey is added or removed.

## A demo site without real customers

To show the app with simulated payments on a public demo server, set `ALLOW_SIMULATED_PAYMENTS=yes`.
The API logs a warning at every start. Never use it where real customers pay.

## The website

- Serve the website and the API over HTTPS. The website's sign-in cookie is sent only over HTTPS in production.
- Set `PUBLIC_API_URL` for the website too (the same address as the API's). The website's Content-Security-Policy
  allows pictures and voice messages only from the website itself and that address.
- `API_INTERNAL_URL` is where the website forwards `/api/v1` requests (the API's address inside your servers).

## Files and running more than one API server

One API server works out of the box: files go to `STORAGE_DIR` on its disk (back that folder up), and request
limits, live updates and scheduled jobs live in that server. To run two or more API servers (or to keep files
off the server):

- **Files:** set `STORAGE_DRIVER=s3` with `S3_BUCKET`, `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` (and
  `S3_ENDPOINT` for Cloudflare R2, Backblaze B2, DigitalOcean Spaces or MinIO). Keep the bucket private: people
  only get files through the API's signed, time-limited links. To move the files uploaded so far, run
  `pnpm --filter @unret/api files:to-s3` once (it copies them with their names and types; nothing is deleted).
- **Redis (`REDIS_URL`):** all servers then share request limits (e.g. sign-in attempts), live updates reach
  people connected to any server, and only one server runs the scheduled jobs (reminders, payment checks,
  invoices). If that server stops, another takes over within a minute.

## The production database

Create it empty, then:

```bash
cd apps/api
npx prisma migrate deploy
NODE_ENV=production ADMIN_EMAIL=you@yourcompany.ro ADMIN_NAME="Your name" ADMIN_PASSWORD='a long password' npx ts-node prisma/seed.ts
```

In production the seed adds only countries and service categories, and the first administrator (Owner)
from `ADMIN_EMAIL` / `ADMIN_PASSWORD` (at least 12 characters). It never adds the demo accounts, which share a
published password. Sign in, turn on two-factor login, and remove `ADMIN_PASSWORD` from the settings. Running the
seed again is safe: it never changes existing data. (`SEED_DEMO=yes` adds the demo data, only for a demo site.)

Never point the automated tests or `pnpm db:test` / `pnpm db:reset-demo` at the production database.
