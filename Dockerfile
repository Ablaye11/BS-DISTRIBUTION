# =============================================================================
# BS ALVÉOLES DU SÉNÉGAL — Image Docker UNIFIÉE (Frontend React + Backend Node)
# 1 seul service, 1 seule URL, 0 problème CORS — prêt pour Railway / Render / VPS
# =============================================================================

# Étape 1 : Build Frontend (Vite -> /app/dist)
FROM node:20-alpine AS frontend-builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts tailwind.config.js ./
COPY public ./public
COPY src ./src
RUN npm run build

# Étape 2 : Build Backend (TypeScript -> /backend/dist)
FROM node:20-alpine AS backend-builder
WORKDIR /backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/tsconfig.json ./
COPY backend/src ./src
RUN npm run build

# Étape 3 : Image finale légère de production
FROM node:20-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=5000

COPY backend/package*.json ./
RUN npm ci --omit=dev

COPY --from=backend-builder /backend/dist ./dist
COPY --from=frontend-builder /app/dist ./public
COPY backend/schema.sql ./schema.sql
RUN mkdir -p /app/data

EXPOSE 5000
CMD ["node", "dist/server.js"]
