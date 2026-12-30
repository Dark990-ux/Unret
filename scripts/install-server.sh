#!/usr/bin/env bash
# UNRET server installer: puts the whole app online on a fresh Linux server (Ubuntu or Debian), with HTTPS.
#
#   curl -fsSL https://raw.githubusercontent.com/Dark990-ux/Unret/main/scripts/install-server.sh | sudo bash
#
# It asks two questions (the address and your administrator email), creates all secret keys itself and starts
# everything. Run the same command again later to install the newest version: your data and settings are kept.
# Without a domain it uses a free address made from the server's IP (for example 49-12-3-4.sslip.io).
set -euo pipefail

REPO_URL="${UNRET_REPO:-https://github.com/Dark990-ux/Unret.git}"
DIR="${UNRET_DIR:-/opt/unret}"
COMPOSE="docker compose -f docker-compose.beta.yml"

say()  { printf '\n\033[1;34m▶ %s\033[0m\n' "$*"; }
ok()   { printf '\033[1;32m✓ %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m! %s\033[0m\n' "$*"; }
die()  { printf '\033[1;31m✗ %s\033[0m\n' "$*" >&2; exit 1; }
# Questions are read from the keyboard even when the script comes through "curl | bash".
ask() { local q="$1" def="${2:-}" a=""; if (exec </dev/tty) 2>/dev/null; then read -r -p "$q${def:+ [$def]}: " a </dev/tty || true; fi; echo "${a:-$def}"; }
ask_secret() { local a=""; if (exec </dev/tty) 2>/dev/null; then read -r -s -p "$1: " a </dev/tty || true; echo >/dev/tty; fi; echo "$a"; }
rand() { openssl rand -hex 32; }

[ "$(id -u)" = 0 ] || die "Run it as administrator: put 'sudo' in front (… | sudo bash)."
command -v apt-get >/dev/null || die "This installer needs Ubuntu or Debian."

say "1/5 Checking the server"
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
disk_gb=$(df -Pk / | awk 'NR==2 {print int($4/1024/1024)}')
echo "Memory: ${mem_mb} MB · free disk: ${disk_gb} GB"
[ "$mem_mb" -ge 1800 ] || die "The server needs at least 2 GB of memory (4 GB recommended)."
[ "$disk_gb" -ge 10 ] || die "The server needs at least 10 GB of free disk."
# Building the app needs more memory than running it: add extra memory on disk (swap) when the server is small.
if [ "$mem_mb" -lt 3800 ] && ! swapon --show | grep -q .; then
  if { fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile; } 2>/dev/null; then
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
    ok "Added 4 GB of swap so the build does not run out of memory"
  else
    rm -f /swapfile; warn "Could not add swap; if the build stops with 'killed', choose a server with 4 GB of memory"
  fi
fi

say "2/5 Installing the tools (Docker, git)"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq && apt-get install -y -qq git curl openssl ca-certificates >/dev/null
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh >/dev/null; fi
docker compose version >/dev/null 2>&1 || die "Docker Compose is missing; install Docker from https://docs.docker.com/engine/install/"
systemctl enable --now docker >/dev/null 2>&1 || true
ok "$(docker --version)"

say "3/5 Getting the newest UNRET"
if [ -d "$DIR/.git" ]; then
  git -C "$DIR" pull --ff-only -q
else
  git clone -q --depth 1 "$REPO_URL" "$DIR"
fi
cd "$DIR"
ok "Version $(git rev-parse --short HEAD) in $DIR"

if [ ! -f .env ]; then
  say "4/5 Settings (only the first time)"
  ip=$(curl -fsS4 --max-time 10 https://api.ipify.org || true)
  default_domain=""
  [ -n "$ip" ] && default_domain="$(echo "$ip" | tr . -).sslip.io"
  echo "The address people will open. If you have a domain, point it (DNS A record) to ${ip:-this server} first."
  echo "No domain yet? Press Enter to use the free address."
  domain="${DOMAIN:-$(ask "Address" "$default_domain")}"
  domain="${domain#https://}"; domain="${domain#http://}"; domain="${domain%%/*}"
  [ -n "$domain" ] || die "An address is needed."
  admin_email="${ADMIN_EMAIL:-$(ask "Your email (your administrator account)")}"
  [[ "$admin_email" == *@*.* ]] || die "That does not look like an email address."
  admin_password="${ADMIN_PASSWORD:-$(ask_secret "Administrator password, at least 12 characters (Enter = make one for me)")}"
  generated=""
  if [ -z "$admin_password" ]; then admin_password="$(openssl rand -base64 18 | tr -d '/+=' | cut -c1-16)"; generated=1; fi
  [ "${#admin_password}" -ge 12 ] || die "The password needs at least 12 characters."
  echo
  echo "Email (strongly recommended): without it nobody can reset a forgotten password."
  echo "A free Brevo account works: brevo.com → SMTP & API → SMTP. Press Enter to skip and add it later."
  smtp_user="${SMTP_USER:-$(ask "Email service login (e.g. 1a2b3c@smtp-brevo.com)")}"
  smtp_host=""; smtp_pass=""; email_from="UNRET <no-reply@unret.ro>"
  if [ -n "$smtp_user" ]; then
    smtp_host="${SMTP_HOST:-$(ask "Email server" "smtp-relay.brevo.com")}"
    smtp_pass="${SMTP_PASS:-$(ask_secret "Email service key (SMTP key)")}"
    email_from="${EMAIL_FROM:-$(ask "Send emails from (an address you confirmed at the email service)" "UNRET <$admin_email>")}"
  fi
  umask 077
  cat > .env <<EOF
# Made by scripts/install-server.sh on $(date -u +%F). Keep this file private; never share or upload it.
DOMAIN=$domain
BETA_CITY=
POSTGRES_PASSWORD=$(rand)
JWT_ACCESS_SECRET=$(rand)
JWT_REFRESH_SECRET=$(rand)
FILE_SIGNING_SECRET=$(rand)
# Encrypts saved IBANs: never change it.
DATA_ENCRYPTION_KEY=$(rand)
ADMIN_EMAIL=$admin_email
ADMIN_NAME=UNRET Admin
ADMIN_PASSWORD=$admin_password
# Email for password resets and notifications (see docs/email.md). Empty: emails only go to the log.
SMTP_HOST=$smtp_host
SMTP_PORT=587
SMTP_USER=$smtp_user
SMTP_PASS=$smtp_pass
EMAIL_FROM=$email_from
EMAIL_VERIFICATION=
# Payments: customers pay professionals directly (cash or transfer); no money goes through UNRET.
PAYMENT_PROVIDER=none
STRIPE_SECRET_KEY=
STRIPE_WEBHOOK_SECRET=
SMS_PROVIDER=
ANTHROPIC_API_KEY=
EOF
  ok "Settings saved in $DIR/.env with new random keys"
else
  say "4/5 Settings: keeping the existing $DIR/.env"
  domain=$(grep -E '^DOMAIN=' .env | cut -d= -f2-)
fi

# Open the web ports if the server's firewall is on.
if command -v ufw >/dev/null && ufw status | grep -q "Status: active"; then ufw allow 80/tcp >/dev/null; ufw allow 443/tcp >/dev/null; fi

say "5/5 Building and starting (the first time takes 5–15 minutes)"
$COMPOSE up -d --build --remove-orphans
docker image prune -f >/dev/null 2>&1 || true

echo "Waiting for the site to answer at https://$domain …"
up=""
for _ in $(seq 1 60); do
  if curl -fsS --max-time 5 "https://$domain/api/v1/app/config" >/dev/null 2>&1; then up=1; break; fi
  sleep 5
done

echo
if [ -n "$up" ]; then ok "UNRET is online: https://$domain"; else
  warn "The site does not answer yet. If the address is new, wait a few minutes and open https://$domain"
  warn "Problems? See the log:  cd $DIR && $COMPOSE logs --tail 50 api caddy"
fi
cat <<EOF

  Website (and iPhone app):  https://$domain
  Administrator:             ${admin_email:-the email in $DIR/.env}
EOF
if [ -n "${generated:-}" ]; then
  printf '  Administrator password:    \033[1m%s\033[0m   ← write it down now, it is shown only once\n' "$admin_password"
fi
if ! grep -qE '^SMTP_HOST=.+' .env; then
  printf '\n  \033[1;33m!\033[0m Emails are off: password resets do not work yet. Add SMTP_* in %s/.env (see docs/email.md),\n    then run this installer again.\n' "$DIR"
fi
cat <<EOF

  Android app: on GitHub open Actions → "Android app" → Run workflow and type https://$domain
  To update later, run the same install command again.
EOF
