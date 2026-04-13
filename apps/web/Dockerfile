FROM node:20-alpine AS builder
WORKDIR /app

# Allow npm to work through corporate SSL inspection proxies
ENV NODE_TLS_REJECT_UNAUTHORIZED=0

COPY package*.json ./
RUN npm ci --legacy-peer-deps

COPY . .

# Build Next.js
# NEXT_PUBLIC_* vars must be baked in at build time for client-side access
ARG API_URL=http://api:3001
ARG NEXT_PUBLIC_TRADER_KEY=your_secure_trader_key_here
ENV API_URL=$API_URL
ENV NEXT_PUBLIC_TRADER_KEY=$NEXT_PUBLIC_TRADER_KEY
RUN npm run build

# ── Production image ──────────────────────────────────────────
FROM node:20-alpine AS production
WORKDIR /app

RUN apk add --no-cache curl

ENV NODE_ENV=production
ENV NODE_TLS_REJECT_UNAUTHORIZED=0

# Reuse node_modules from builder (includes typescript needed for next.config.ts)
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/next.config.ts ./
COPY package*.json ./

EXPOSE 3000

CMD ["npm", "start"]
