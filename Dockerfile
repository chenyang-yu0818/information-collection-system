FROM node:24-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY index.html server.mjs storage.mjs ./
COPY src ./src
COPY seed ./seed

RUN mkdir -p /app/data/uploads && chown -R node:node /app

USER node

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=4173 \
    DATA_DIR=/app/data \
    UPLOAD_DIR=/app/data/uploads \
    INITIAL_WORKSPACE_FILE=/app/seed/initial-workspace.json

EXPOSE 4173

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4173/api/health || exit 1

CMD ["node", "server.mjs"]
