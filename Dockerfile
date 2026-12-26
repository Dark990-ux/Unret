# One Dockerfile, three targets: api, web, mobile-web. Used by docker-compose.yml and docker-compose.beta.yml.
# Everything is built in a full build stage; each final image keeps only what it needs to run
# (a slim Debian base, production packages only), so images are small and quick to download.
FROM node:22-bookworm-slim AS base
# OpenSSL: needed by the database library (Prisma). CA certificates: for HTTPS to Stripe, email, etc.
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate
WORKDIR /app

# ── Build: all packages, all tools ──
FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml .npmrc ./
COPY packages/shared/package.json packages/shared/
COPY apps/api/package.json apps/api/
COPY apps/web/package.json apps/web/
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
RUN pnpm --filter @unret/shared build

# ── API ──
FROM build AS api-build
WORKDIR /app/apps/api
# The database setup script is compiled to plain JavaScript, so the final image needs no TypeScript tools.
RUN npx prisma generate && npx nest build \
 && npx tsc prisma/seed.ts prisma/seed-pros.ts --outDir dist-seed --module commonjs --target es2022 --esModuleInterop --skipLibCheck --resolveJsonModule
# The API with its production packages only (and the shared package), in one folder.
WORKDIR /app
RUN pnpm --filter @unret/api deploy --prod --legacy /out/api && rm -rf /out/api/src /out/api/test

FROM base AS api
ENV NODE_ENV=production
# The database tool, same version as the project's, for applying migrations at start.
RUN npm install -g prisma@5.22.0 && npm cache clean --force
WORKDIR /app
COPY --from=api-build --chown=node:node /out/api ./
RUN prisma generate && mkdir -p /data/uploads && chown -R node:node /data /app/node_modules/.prisma
USER node
EXPOSE 4000
# Applies migrations, adds base data (and demo data outside production; safe to repeat), starts the server.
CMD ["sh", "-c", "prisma migrate deploy && node dist-seed/seed.js && node dist/main.js"]

# ── Website (Next.js); proxies /api/v1 and /socket.io to the API container ──
FROM build AS web-build
ARG API_INTERNAL_URL=http://api:4000
ENV API_INTERNAL_URL=$API_INTERNAL_URL NEXT_TELEMETRY_DISABLED=1
WORKDIR /app/apps/web
RUN npx next build

FROM base AS web
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=web-build --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=web-build --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=web-build --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

# ── Mobile app, web build: same code as the iOS/Android app, served in the browser ──
FROM build AS mobile-build
WORKDIR /app/apps/mobile
RUN EXPO_PUBLIC_API_URL=/ CI=1 npx expo export --platform web --output-dir dist --clear

FROM base AS mobile-web
COPY --from=mobile-build /app/apps/mobile/dist ./dist
COPY --from=mobile-build /app/apps/mobile/scripts/serve-web.js ./serve-web.js
ENV API_HOST=api API_PORT=4000 PORT=8081
USER node
EXPOSE 8081
CMD ["node", "serve-web.js", "dist"]
