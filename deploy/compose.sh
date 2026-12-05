#!/usr/bin/env bash
# Runs `docker compose` on this environment's stack with the deployed image tag.
#
# The environment is the folder this script lives in (its parent), for example
# /opt/montelingo/staging. Usage, from anywhere:
#
#   /opt/montelingo/staging/deploy/compose.sh ps
#   /opt/montelingo/production/deploy/compose.sh logs -f api
#
# deploy.sh records the tag in .image-tag.env, so commands run between deploys
# use the images that are actually running.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$root"

if [[ ! -f .env ]]; then
  echo "compose.sh: $root/.env is missing (see .env.production.example)" >&2
  exit 1
fi

env_files=(--env-file .env)
if [[ -f .image-tag.env ]]; then
  env_files+=(--env-file .image-tag.env)
fi

exec docker compose -f compose.prod.yaml "${env_files[@]}" "$@"
