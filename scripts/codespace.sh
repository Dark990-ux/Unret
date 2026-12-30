#!/usr/bin/env bash
# Starts the UNRET demo (website, app, server, test email inbox) in a GitHub Codespace.
# Runs by itself each time the codespace starts; safe to run again by hand:  bash scripts/codespace.sh
set -euo pipefail
cd "$(dirname "$0")/.."

if [ -n "${CODESPACE_NAME:-}" ]; then
  domain="${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
  web="https://${CODESPACE_NAME}-3000.${domain}"
  app="https://${CODESPACE_NAME}-8081.${domain}"
  mail="https://${CODESPACE_NAME}-8025.${domain}"
else
  web="http://localhost:3000"; app="http://localhost:8081"; mail="http://localhost:8025"
fi

# Settings for docker compose: this codespace's addresses, and the free launch (customers pay professionals directly).
# Only a file written by this script is replaced; your own .env is left alone.
marker="# Written by scripts/codespace.sh"
if [ ! -f .env ] || head -1 .env | grep -qF "$marker"; then
  cat > .env <<ENV
$marker
PUBLIC_WEB_URL=$web
WEB_ORIGIN=$web,$app
PAYMENT_PROVIDER=none
ENV
fi

printf '\n\033[1m▶ Starting UNRET. The first time takes 10–15 minutes (everything is built); later starts take about a minute.\033[0m\n\n'
for _ in $(seq 60); do docker info >/dev/null 2>&1 && break; sleep 2; done
docker compose up -d --build

printf '\nWaiting for the website'
for _ in $(seq 180); do
  if curl -sf -o /dev/null http://localhost:3000 && curl -sf -o /dev/null http://localhost:4000/api/v1/app/config; then ok=1; break; fi
  printf '.'; sleep 5
done
echo
if [ -z "${ok:-}" ]; then
  echo "The website does not answer yet. See what is happening:  docker compose logs --tail 50 api web"
  exit 0
fi
cat <<MSG

  ✓ UNRET is running

  Website:            $web
  App (phone view):   $app
  Test email inbox:   $mail   (password reset links and other emails arrive here)

  Sign in with (password for all: Unret-demo-2026!)
    Administrator:    admin@unret.ro
    Client:           ana.popescu@example.com
    Professional:     ion.electric@example.com

  The same links are in the "Ports" tab below. Guide: docs/try-it-online.md

MSG
