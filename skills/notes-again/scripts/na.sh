#!/bin/sh
set -eu

config="${NOTES_AGENT_CONFIG:-$HOME/.config/notes-again/agent.json}"

field() {
  [ -f "$config" ] || return 0
  sed -n "s/.*\"$1\" *: *\"\([^\"]*\)\".*/\1/p" "$config" | head -n 1
}

url="${NOTES_AGENT_URL:-$(field url)}"
token="${NOTES_AGENT_TOKEN:-$(field token)}"

if [ "${1-}" = "where" ]; then
  echo "url: ${url:-not set}"
  echo "inbox: $(field inbox)"
  echo "library: $(field library)"
  [ -n "$token" ] && echo "token: set" || echo "token: not set"
  exit 0
fi

if [ -z "$url" ] || [ -z "$token" ]; then
  echo "Not connected. In Notes Again open Settings > AI > Agent skills and turn on agent access (it writes $config), or set NOTES_AGENT_URL and NOTES_AGENT_TOKEN." >&2
  exit 2
fi

if [ "$#" -lt 2 ]; then
  echo "usage: na.sh METHOD /api/path [json-body | @file.json]" >&2
  echo "       na.sh where" >&2
  exit 2
fi

method=$1
path=$2
body=${3-}
target="${url%/}$path"

if [ -n "$body" ]; then
  exec curl -sS --fail-with-body -X "$method" "$target" \
    -H "Authorization: Bearer $token" \
    -H "Content-Type: application/json" \
    --data-binary "$body"
fi

exec curl -sS --fail-with-body -X "$method" "$target" \
  -H "Authorization: Bearer $token"
