FROM docker.io/library/node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400 AS dependencies
WORKDIR /workspace
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY patches patches
COPY backend/services/blockchain-service/package.json backend/services/blockchain-service/package.json
COPY backend/services/blockchain-service/src backend/services/blockchain-service/src
RUN corepack enable \
    && corepack prepare pnpm@10.34.5 --activate \
    && pnpm install --filter exaearn-blockchain-service --frozen-lockfile \
    && pnpm --filter exaearn-blockchain-service --prod deploy /runtime

FROM docker.io/library/node:22-alpine@sha256:83d923b3c7447fd998cbada9d918d67f64efc7375a104f4ce681f0e8cd496400
RUN apk upgrade --no-cache \
    && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    && rm -f /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /usr/local/bin/pnpm /usr/local/bin/pnpx \
    && addgroup -S exaearn \
    && adduser -S exaearn -G exaearn
WORKDIR /workspace
COPY --from=dependencies --chown=exaearn:exaearn /runtime ./
RUN mkdir -p /workspace/logs \
    && chown exaearn:exaearn /workspace /workspace/logs
USER exaearn
ENV NODE_ENV=production PORT=4000
EXPOSE 4000
STOPSIGNAL SIGTERM
CMD ["node", "src/index.js"]
