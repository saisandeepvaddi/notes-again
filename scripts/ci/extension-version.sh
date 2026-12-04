#!/bin/sh
set -eu
version="${1#desktop-v}"
base="${version%%-*}"
case "$version" in
  *-*) build="${version##*[!0-9]}" ;;
  *) build=100 ;;
esac
echo "$base.${build:-0}"
