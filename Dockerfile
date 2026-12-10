# Aether 6.0 image. Multi-arch by design: the official Node image supports
# linux/amd64 and linux/arm64, and Aether has no native addons (passwords use
# Node's built-in scrypt), so the same Dockerfile builds on both.
FROM node:22-alpine

ARG AETHER_VERSION=6.0.0
ARG TARGETARCH
# 0 = slim artifact (no proxy packages); 1 = image with the browser proxy.
ARG AETHER_INCLUDE_PROXY=1
LABEL org.opencontainers.image.version=$AETHER_VERSION
LABEL org.opencontainers.image.title="Aether"
LABEL org.opencontainers.image.source="https://github.com/JustB3Tr/aether"
LABEL org.opencontainers.image.licenses="UNLICENSED"

ENV NODE_ENV=production
ENV AETHER_DEPLOYMENT=hosted
ENV PORT=3000

RUN apk add --no-cache curl

WORKDIR /app

COPY package.json package-lock.json ./
COPY tools/patch-hammerhead-tls.mjs ./tools/patch-hammerhead-tls.mjs
# bufferutil is a transitive ws helper with prebuilt linux-x64 binaries but no
# linux-arm64 prebuild, so ARM64 builds compile it. Build tools are removed
# afterwards. Set AETHER_INCLUDE_PROXY=0 for a slim image without the proxy.
RUN apk add --no-cache --virtual .build-deps python3 make g++ \
    && if [ "$AETHER_INCLUDE_PROXY" = "1" ]; then npm ci --omit=dev; else npm ci --omit=dev --omit=optional; fi \
    && npm cache clean --force \
    && apk del .build-deps

# Only the 6.0 runtime is shipped. archive/, tests, docs and local evidence stay out.
COPY server.js ./
COPY server/ ./server/
COPY security/ ./security/
COPY public/ ./public/
COPY data/ ./data/
COPY tools/restore-backup.mjs ./tools/restore-backup.mjs

RUN mkdir -p /app/userdata && chown -R node:node /app/userdata

USER node

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=10s --retries=3 \
  CMD curl -sf http://localhost:3000/health || exit 1

CMD ["node", "server.js"]
