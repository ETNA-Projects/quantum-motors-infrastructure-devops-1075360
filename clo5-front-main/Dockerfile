# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

COPY package.json yarn.lock ./
RUN corepack enable && corepack prepare yarn@1.22.22 --activate && yarn install --frozen-lockfile

COPY . .

# URL de l'API backend — passée à la build pour NEXT_PUBLIC_*
ARG NEXT_PUBLIC_API_URL=http://localhost:3000
ENV NEXT_PUBLIC_API_URL=$NEXT_PUBLIC_API_URL

# Build Next.js en mode standalone (output: 'standalone' dans next.config.js)
# → génère .next/standalone qui contient uniquement les deps réellement utilisées
RUN yarn build

# ── Production stage ──────────────────────────────────────────────────────────
FROM node:20-alpine AS runner

WORKDIR /app

ENV NODE_ENV=production
ENV PORT=4200
ENV HOSTNAME=0.0.0.0

# Copier UNIQUEMENT l'output standalone (server.js + node_modules minimaux),
# les assets statiques et les fichiers public. Plus besoin de node_modules complet.
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/public ./public

EXPOSE 4200

CMD ["node", "server.js"]
