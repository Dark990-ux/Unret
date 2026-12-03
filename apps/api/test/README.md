# API tests

```
apps/api/test/
  unit/           fast checks of rules, no database (payments, payment follow-up, search, IBAN, admin roles)
  integration/    the real API started in memory against a real database
```

The integration tests create their own customers and professionals (unique emails), so they can run
again and again on the same database. They also use the demo accounts (`admin@unret.ro`, `ana.popescu@example.com`),
so the database must be migrated and seeded first.

They run against their own database, `TEST_DATABASE_URL` in `.env` (e.g. `unret_test`), so the thousands of test
accounts, requests and notifications never mix with your development or demo data. Without it they use
`DATABASE_URL` (as on GitHub, where the database is new for every run).

## Run locally

```bash
cd apps/api
pnpm db:test           # once: creates (or resets) the test database, with demo data
pnpm test              # everything (about 15 seconds)
pnpm test:unit         # only the fast checks, no database needed
```

GitHub runs the same on every push (`.github/workflows/ci.yml`): type checks for the API, website and app,
then these tests on a fresh PostgreSQL.

## Writing a test

```ts
import { startApi, newCustomer, newProfessional } from '../helpers';
const api = await startApi();                    // real API on a random port
const c = await newCustomer(api);                // fresh account, c.token
await api.ok('/requests', { token: c.token, body: { ... } });   // fails with the server's message if it is refused
```

Rate limits are switched off only while `NODE_ENV=test`; background jobs (reminders, expiry) don't run on their own —
tests trigger them through the admin endpoint where needed.

## Cleaning the development database

`pnpm db:reset-demo` empties the development database (and its uploads folder) and fills it with fresh demo data.
Both `db:` commands refuse to run with `NODE_ENV=production` or on a database that is not on this computer.
