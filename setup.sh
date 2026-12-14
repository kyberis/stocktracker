#!/usr/bin/env sh
# trefolio setup: checks Node.js, then runs the interactive wizard (scripts/setup.mjs).
# Usage: ./setup.sh [--docker | --native] [--reset-db] [--no-start] [--yes]
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js is required to run this wizard (version 22 for the direct install; 18+ is enough with Docker)." >&2
  echo "Install it from https://nodejs.org (or: nvm install 22)." >&2
  exit 1
fi
exec node scripts/setup.mjs "$@"
