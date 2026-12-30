# Beta test server

> **Quickest way:** [share-the-app.md](share-the-app.md) does all of this with one installer command and builds the
> Android app on GitHub. This page explains the same setup by hand.

A public UNRET site for testers: real accounts, chat and notifications, **no payments through UNRET** (customers pay professionals directly),
HTTPS with a free certificate. It uses `docker-compose.beta.yml`.

## What you need

- A Linux server with Docker, at least **2 GB of RAM** (4 GB is more comfortable while building) and 20 GB of disk.
  Any provider works (Hetzner, DigitalOcean, OVH…). Ubuntu 24.04 is a good choice.
- An address for the beta, e.g. `beta.unret.ro`, with a DNS **A record** pointing to the server's IP address.
  Set it before the first start: the HTTPS certificate is requested for that address.

## 1. Install Docker on the server

```bash
curl -fsSL https://get.docker.com | sh
```

## 2. Copy the app to the server

Either clone the repository, or upload the zip and unpack it:

```bash
scp unret.zip root@SERVER_IP:/opt/
ssh root@SERVER_IP
cd /opt && apt-get install -y unzip && unzip unret.zip && cd unret
```

## 3. Fill in the settings

```bash
cp .env.beta.example .env
nano .env
```

Make each random value with `openssl rand -hex 32` (a different one for each line). Put your own email and a
strong password in `ADMIN_EMAIL` / `ADMIN_PASSWORD`: that is your administrator account.
Without the `SMTP_*` settings nobody receives emails (password resets, notifications); see [email.md](email.md).
Put the beta's city in `BETA_CITY` (shown as "Beta · City" next to the logo). Testers send feedback with the
**Feedback** button; you read it in **Administration → Support**. The full launch list is in [beta-launch.md](beta-launch.md).

## 4. Start

```bash
docker compose -f docker-compose.beta.yml up -d --build
```

The first build takes 5–15 minutes. Then open `https://beta.unret.ro` (your DOMAIN) and sign in with the
administrator account. Testers create their own accounts.

The administration pages ask for two-factor authentication: open **Settings → Two-factor authentication**, add
the key to an authenticator app, then sign out and sign in again with the 6-digit code.

## Everyday commands

| What | Command |
| --- | --- |
| See if everything runs | `docker compose -f docker-compose.beta.yml ps` |
| Read the API log | `docker compose -f docker-compose.beta.yml logs -f api` |
| Install a new version | `git pull` (or upload the new zip), then the start command again |
| Stop | `docker compose -f docker-compose.beta.yml down` (data is kept) |

Backups are written every day to `./backups` (30 days). Copy them somewhere else from time to time.

## The phone app for testers

The app talks to the same address. Change `EXPO_PUBLIC_API_URL` in the `beta` profile of `apps/mobile/eas.json` if
your address is not `https://beta.unret.ro`, then:

```bash
cd apps/mobile
npx eas-cli build --profile beta --platform android
```

Expo gives a link to an installable Android file (APK) you can send to testers. iPhone testers need TestFlight
(Apple Developer account): `npx eas-cli build --profile beta --platform ios`, then `npx eas-cli submit -p ios`.

## Before real customers

The beta runs with `PAYMENT_PROVIDER=none`: customers pay professionals directly. For a test site with simulated card
payments set `PAYMENT_PROVIDER=mock` and `ALLOW_SIMULATED_PAYMENTS=yes`. For card payments through UNRET follow
[payments.md](payments.md) and [production.md](production.md).
