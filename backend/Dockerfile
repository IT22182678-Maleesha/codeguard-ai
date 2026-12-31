FROM node:24-alpine AS build
WORKDIR /workspace
RUN apk add --no-cache python3 make g++
COPY package.json package-lock.json ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN npm ci
RUN npm rebuild prisma @prisma/engines esbuild bcrypt
COPY backend ./backend
RUN DATABASE_URL=postgresql://placeholder:placeholder@localhost:5432/placeholder npm run db:generate --workspace @codeguard/backend
RUN npm run build --workspace @codeguard/backend

FROM node:24-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /workspace/node_modules ./node_modules
COPY --from=build --chown=app:app /workspace/package.json ./package.json
COPY --from=build --chown=app:app /workspace/backend/package.json ./backend/package.json
COPY --from=build --chown=app:app /workspace/backend/dist ./backend/dist
COPY --from=build --chown=app:app /workspace/backend/prisma ./backend/prisma
COPY --from=build --chown=app:app /workspace/backend/prisma.config.ts ./backend/prisma.config.ts
COPY --from=build --chown=app:app /workspace/frontend/package.json ./frontend/package.json
USER app
EXPOSE 4000
CMD ["node", "backend/dist/server.js"]
