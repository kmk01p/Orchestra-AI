# 오케스트라 운영용 이미지 (Next.js standalone)
# 빌드:  docker build -t orchestra .
# 실행:  docker compose -f docker-compose.prod.yml up -d
FROM node:22-slim AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:22-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-slim AS run
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
# 웹 서버(엔진 포함)에 필요한 파일만
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
# 시작할 때 DB 테이블을 최신으로 맞추기 위한 파일
COPY --from=build /app/db ./db
COPY --from=build /app/scripts/migrate.mjs ./scripts/migrate.mjs
USER node
EXPOSE 3000
CMD ["sh", "-c", "node scripts/migrate.mjs && node server.js"]
