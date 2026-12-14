# trefolio — production image for self-hosting with Docker.
# Built and started by docker-compose.yml (./setup.sh writes the config).
FROM node:22-bookworm-slim

WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY . .

# Public URL of Clara, baked into the browser bundle at build time.
ARG NEXT_PUBLIC_CLARA_URL=""
ENV NEXT_PUBLIC_CLARA_URL=${NEXT_PUBLIC_CLARA_URL}
# The build reads nothing from the real database; keep its scratch file out of the volume.
RUN TREFOLIO_DATA_DIR=/tmp/build-data NODE_OPTIONS=--max-old-space-size=6144 npx next build

ENV NODE_ENV=production \
    TREFOLIO_DATA_DIR=/data \
    PORT=3010
VOLUME /data
EXPOSE 3010

# Apply new migrations on every start (safe to repeat), then serve.
CMD ["sh", "-c", "npm run db:migrate && exec npx next start -p 3010 -H 0.0.0.0"]
