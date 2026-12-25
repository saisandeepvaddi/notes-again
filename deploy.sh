#!/usr/bin/env bash
# One-shot deploy: push -> build the image here -> send it -> snapshot -> restart.
# Builds locally because compiling the server needs more memory than a small VPS has.
# Set VPS_USER and VPS_HOST in your shell.
set -euo pipefail

# --- configure once -----------------------------------------------------
REMOTE_USER=$VPS_USER
REMOTE_HOST=$VPS_HOST
REMOTE_PATH="~/notes-again"
BRANCH="main"
PLATFORM="linux/amd64"
IMAGE="notes-again-app"
# -------------------------------------------------------------------------

cd "$(dirname "$0")"

current_branch=$(git rev-parse --abbrev-ref HEAD)
if [ "$current_branch" != "$BRANCH" ]; then
  echo "You're on '$current_branch'. Switch to '$BRANCH' first, nothing was deployed." >&2
  exit 1
fi

if [ -n "$(git status --porcelain)" ]; then
  echo "Uncommitted changes — commit or stash first, nothing was deployed:" >&2
  git status --short
  exit 1
fi

echo "==> Pushing $BRANCH..."
git push origin "$BRANCH"

echo "==> Building the $PLATFORM image..."
docker buildx build --platform "$PLATFORM" --load -t "$IMAGE:deploy" .

echo "==> Sending it to $REMOTE_HOST..."
docker save "$IMAGE:deploy" | gzip | ssh "$REMOTE_USER@$REMOTE_HOST" "gunzip | docker load"

echo "==> Restarting on $REMOTE_HOST..."
ssh "$REMOTE_USER@$REMOTE_HOST" bash -s <<EOF
set -euo pipefail
cd $REMOTE_PATH
git fetch origin
git checkout $BRANCH
git merge --ff-only "origin/$BRANCH"
echo "-- snapshot --"
docker compose exec -T app notes-again snapshot </dev/null
echo "-- restarting (the old image stays as $IMAGE:previous) --"
docker tag $IMAGE:latest $IMAGE:previous
docker tag $IMAGE:deploy $IMAGE:latest
docker compose up -d --no-build --wait </dev/null
docker compose exec -T app notes-again doctor </dev/null
EOF

echo "==> Done."
