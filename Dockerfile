FROM node:24-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci --no-audit --no-fund
COPY . .
RUN npm run build

FROM node:24-alpine
RUN apk add --no-cache tzdata
WORKDIR /app
ENV NODE_ENV=production NODE_NO_WARNINGS=1 DATA_DIR=/data TZ=Asia/Seoul HOST=0.0.0.0 PORT=8089
COPY package*.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY server ./server
COPY shared ./shared
COPY --from=build /app/dist ./dist
USER node
EXPOSE 8089
HEALTHCHECK --interval=30s --timeout=3s CMD wget -qO- http://127.0.0.1:8089/healthz || exit 1
CMD ["node", "server/index.js"]
