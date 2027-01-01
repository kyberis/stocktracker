#!/bin/bash
# Usage: publish.sh <staged dir> <bucket> <distribution id>. Assets go up before the pages that use them; stale files are removed last.
set -euo pipefail
[[ ${2:-} == trefolio-site-* && ${3:-} == E* ]] || { echo "bad bucket or distribution"; exit 1; }
d=$1 b="s3://$2" id=$3; [ -f "$d/sitemap.xml" ] && [ -f "$d/404.html" ] || { echo "not a staged site"; exit 1; }
up() { aws s3 cp --only-show-errors --recursive "$d" "$b" --exclude "*" "$@"; }
page="public, max-age=0, must-revalidate" asset="public, max-age=3600, must-revalidate"
for t in "css:text/css; charset=utf-8" "js:application/javascript; charset=utf-8" "svg:image/svg+xml" "png:image/png"; do up --include "assets/*.${t%%:*}" --content-type "${t#*:}" --cache-control "$asset"; done
up --include "*.txt" --content-type "text/plain; charset=utf-8" --cache-control "$page"
up --include "*.xml" --content-type "application/xml" --cache-control "$page"
up --include "*.html" --content-type "text/html; charset=utf-8" --cache-control "$page"
aws s3 sync --only-show-errors --size-only --delete "$d" "$b"
aws cloudfront create-invalidation --distribution-id "$id" --paths "/*" --query Invalidation.Status --output text
