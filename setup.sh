#!/usr/bin/env sh
# trefolio setup: checks Node.js, then runs the interactive wizard (scripts/setup.mjs).
# Usage: ./setup.sh [--reset-db] [--no-start] [--yes]
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22 is required. Install it from https://nodejs.org (or: nvm install 22)." >&2
  exit 1
fi
exec node scripts/setup.mjs "$@"
