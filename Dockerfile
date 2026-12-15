# Production image for dwarpal. Mirrors what Render runs:
#   build  → npm ci && npm run build
#   start  → npm run migration:deploy && npm run start:prod
#
# Build locally:   docker build -t samrajya-dwarpal .
# Run locally:     docker run --env-file .env -p 3000:3000 samrajya-dwarpal

# ---------- 1. build stage: has devDependencies + tsc ----------
FROM node:22-alpine AS builder
WORKDIR /app

# Native modules (argon2) need a toolchain at install time.
RUN apk add --no-cache python3 make g++

COPY package*.json ./
RUN npm ci

COPY . .
RUN npm run build

# ---------- 2. runtime stage: prod deps + dist only ----------
FROM node:22-alpine AS runner
WORKDIR /app

# netcat for the DB wait-loop at startup.
RUN apk add --no-cache netcat-openbsd

ENV NODE_ENV=production

COPY package*.json ./
# Reinstall with --omit=dev so the runtime image carries no tsc, no jest, etc.
RUN npm ci --omit=dev && npm cache clean --force

# Only the compiled output; no TypeScript sources.
COPY --from=builder /app/dist ./dist

EXPOSE 3000

# Wait for the DB, apply pending migrations (migration:deploy = typeorm
# migration:run against dist/, no rebuild), then boot the server.
CMD ["sh", "-c", "until nc -z \"$DB_HOST\" \"$DB_PORT\"; do echo \"waiting for $DB_HOST:$DB_PORT...\"; sleep 2; done; echo 'db is up, running migrations'; npm run migration:deploy && npm run start:prod"]
