#!/bin/sh
set -e
echo "Running database migrations…"
migrate -path /app/migrations -database "$DATABASE_URL" up
echo "Starting API…"
exec node dist/index.js
