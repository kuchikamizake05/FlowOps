FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package*.json ./
COPY backend/package.json backend/
RUN npm ci
COPY backend/src backend/src
COPY backend/tsconfig.json backend/
RUN npm run build && npm prune --omit=dev
FROM node:22-bookworm-slim
WORKDIR /app
COPY --from=build /app/node_modules node_modules
COPY --from=build /app/backend/dist backend/dist
COPY backend/package.json backend/package.json
COPY backend/database/schema.sql backend/database/schema.sql
USER node
CMD ["node","backend/dist/server.js"]
