FROM node:24-bookworm-slim AS build

WORKDIR /app
ENV npm_config_update_notifier=false

COPY package.json package-lock.json tsconfig.base.json ./
COPY server/api/package.json server/api/package.json
COPY frontend/package.json frontend/package.json
COPY server/mcp/package.json server/mcp/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/adapters/package.json packages/adapters/package.json
RUN npm ci

COPY . .
RUN npm run build
RUN npm prune --omit=dev

FROM node:24-bookworm-slim AS runtime

ENV NODE_ENV=production \
    PORT=3100 \
    HOST=0.0.0.0 \
    DATA_DIR=/app/data \
    PUBLIC_DIR=/app/server/api/public \
    WEB_DIST_DIR=/app/frontend/dist

WORKDIR /app

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/package.json ./package.json
COPY --from=build /app/packages ./packages
COPY --from=build /app/server/api/package.json ./server/api/package.json
COPY --from=build /app/server/api/dist ./server/api/dist
COPY --from=build /app/frontend/dist ./frontend/dist

RUN mkdir -p /app/data /app/server/api/public/uploads \
    && chown -R node:node /app/data /app/server/api/public

USER node
WORKDIR /app/server/api

EXPOSE 3100

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3100/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "dist/index.js"]
