# syntax=docker/dockerfile:1

# Dependency install is separated from the build so a code change never re-runs npm ci, and the
# runner image carries only production dependencies. Static assets are precompressed during the
# build, so the running container does no compression work.
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run build:all

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    DPX_DIST_DIR=/app/dist
COPY --from=deps /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server ./dist-server
COPY package.json ./
EXPOSE 3000
CMD ["node", "dist-server/server.mjs"]
