# Clara — production image for self-hosting with Docker.
# Build context: external/etracker (see docker-compose.yml).
FROM node:22-bookworm-slim

RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
# Prisma reads DATABASE_URL while generating the client; no database is contacted.
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build

COPY . .
RUN npm ci --no-audit --no-fund
RUN NODE_OPTIONS=--max-old-space-size=6144 npx next build

ENV NODE_ENV=production PORT=3001
EXPOSE 3001

# Bring the database schema up to date on every start, then serve.
CMD ["sh", "-c", "npx prisma migrate deploy && exec npx next start -p 3001 -H 0.0.0.0"]
