FROM node:krypton-alpine AS deps
WORKDIR /usr/app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci -w apps/api --ignore-scripts

FROM deps AS builder
COPY apps/api ./apps/api
RUN npm run build -w apps/api

FROM node:krypton-alpine AS runner
WORKDIR /usr/app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/
RUN npm ci --omit=dev -w apps/api --ignore-scripts
COPY --from=builder --chown=node:node /usr/app/apps/api/dist ./apps/api/dist
USER node
CMD ["node", "apps/api/dist/src/main.js"]
