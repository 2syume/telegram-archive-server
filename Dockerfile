FROM node:26.14.0-bookworm-slim AS builder
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN npm install --global "$(node -p 'require("./package.json").packageManager')" \
    && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build

FROM builder AS production-dependencies
RUN pnpm prune --prod

FROM node:26.14.0-bookworm-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=builder /app/dist ./dist
COPY --from=production-dependencies /app/node_modules ./node_modules
COPY --from=builder /app/public ./public
USER node
CMD ["node", "dist/main.js"]
