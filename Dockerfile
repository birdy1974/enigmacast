# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-bookworm-slim AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN npm run build

FROM node:22-bookworm-slim AS runner
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    HOSTNAME=0.0.0.0 \
    PORT=3333 \
    FFMPEG_PATH=/usr/bin/ffmpeg
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates \
    && rm -rf /var/lib/apt/lists/*
RUN groupadd --system --gid 1001 enigma && useradd --system --uid 1001 --gid enigma --home-dir /app enigma \
    && mkdir -p /app/storage && chown -R enigma:enigma /app/storage
COPY --from=builder --chown=enigma:enigma /app/.next/standalone ./
COPY --from=builder --chown=enigma:enigma /app/.next/static ./.next/static
COPY --from=builder --chown=enigma:enigma /app/public ./public
COPY --from=builder --chown=enigma:enigma /app/scripts/start-container.mjs ./scripts/start-container.mjs
USER enigma
EXPOSE 3333 1935
CMD ["node", "scripts/start-container.mjs"]
