#!/bin/sh
set -eu

if [ -z "${NOTES_AGENT_URL:-}" ] || [ -z "${NOTES_AGENT_TOKEN:-}" ]; then
  echo "Set NOTES_AGENT_URL (for example http://127.0.0.1:47821) and NOTES_AGENT_TOKEN (an agent token from Settings > AI)." >&2
  exit 2
fi

if [ "$#" -lt 2 ]; then
  echo "usage: na.sh METHOD /api/path [json-body | @file.json]" >&2
  exit 2
fi

method=$1
path=$2
body=${3-}
url="${NOTES_AGENT_URL%/}$path"

if [ -n "$body" ]; then
  exec curl -sS --fail-with-body -X "$method" "$url" \
    -H "Authorization: Bearer $NOTES_AGENT_TOKEN" \
    -H "Content-Type: application/json" \
    --data-binary "$body"
fi

exec curl -sS --fail-with-body -X "$method" "$url" \
  -H "Authorization: Bearer $NOTES_AGENT_TOKEN"
