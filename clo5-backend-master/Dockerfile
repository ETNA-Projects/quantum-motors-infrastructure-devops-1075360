# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

RUN apk add --no-cache openssl libc6-compat

ENV PRISMA_CLI_BINARY_TARGETS=linux-musl-openssl-3.0.x

# Yarn Berry : copier le binaire et la config avant npm install
COPY .yarn ./.yarn
COPY .yarnrc.yml package.json yarn.lock ./

RUN yarn install --immutable

# Sources
COPY prisma ./prisma
COPY src ./src
COPY tsconfig.json babel.config.js ./

# Générer le client Prisma puis compiler TypeScript
RUN yarn prisma:generate
RUN yarn build

# ── Production stage ──────────────────────────────────────────────────────────
FROM node:20-alpine

WORKDIR /app

RUN apk add --no-cache openssl libc6-compat

ENV NODE_ENV=production
ENV PRISMA_CLI_BINARY_TARGETS=linux-musl-openssl-3.0.x

# Artefacts de build
COPY --from=builder /app/build ./build
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma

# Images statiques servies par l'API
COPY images ./images

COPY package.json ./

EXPOSE 3000

CMD ["node", "build/index.js"]
