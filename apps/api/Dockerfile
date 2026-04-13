FROM node:20-alpine AS builder
WORKDIR /app

# Allow npm/prisma to work through corporate SSL inspection proxies
ENV NODE_TLS_REJECT_UNAUTHORIZED=0

# Install OpenSSL so Prisma generates the correct linux-musl-openssl-3.0.x binary
RUN apk add --no-cache openssl

COPY package*.json ./
RUN npm ci --legacy-peer-deps

COPY . .
RUN npx prisma generate
RUN npm run build

# ── Production image ──────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

# Install curl for healthcheck + openssl for Prisma migration engine
RUN apk add --no-cache curl openssl

# SSL bypass for corporate proxy environments
ENV NODE_TLS_REJECT_UNAUTHORIZED=0

COPY package*.json ./
RUN npm ci --legacy-peer-deps && npm cache clean --force

# Copy compiled output and ALL prisma binaries (pre-downloaded in builder)
COPY --from=builder /app/dist ./dist
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma

# Copy prisma schema for migrations
COPY prisma ./prisma

# Copy config seed scripts (ts-node runs them for initial seeding)
COPY src/config ./src/config
COPY rag ./rag
COPY tsconfig.json ./

EXPOSE 3001

# Run DB migrations then start the server
CMD ["sh", "-c", "npx prisma migrate deploy && node dist/src/main.js"]
