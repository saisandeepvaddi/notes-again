#!/bin/sh
set -eu

here=$(cd "$(dirname "$0")/.." && pwd)
cd "$here"

if ! xcrun xctrace list devices 2>/dev/null | grep -qE "iPhone|iPad"; then
  echo "No iPhone found. Connect it, unlock it, trust this computer and turn on Developer Mode." >&2
  exit 1
fi

sh modules/notes-core/scripts/build-ios.sh
pnpm install
npx expo prebuild --platform ios --no-install
(cd ios && pod install)
npx expo run:ios --device --configuration Release
