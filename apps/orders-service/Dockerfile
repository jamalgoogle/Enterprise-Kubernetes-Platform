# syntax=docker/dockerfile:1.7
# ---- stage 1: production dependencies only ----
FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# ---- stage 2: minimal runtime, non-root ----
FROM node:22-alpine AS runtime
ENV NODE_ENV=production
RUN addgroup -g 10001 -S app && adduser -u 10001 -S -G app app
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src
USER 10001:10001
EXPOSE 3003
CMD ["node", "src/index.js"]
