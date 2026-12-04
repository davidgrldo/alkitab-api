#!/usr/bin/env bash
set -euo pipefail

repo_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
mkdir -p "$repo_dir/data"
if [[ ! -s "$repo_dir/data/kjv.json" ]]; then
  tmp_file="$(mktemp "$repo_dir/data/kjv.json.XXXXXX")"
  trap 'rm -f "$tmp_file"' EXIT
  curl --fail --location --retry 3 --output "$tmp_file" \
    https://github.com/davidgrldo/alkitab-api/releases/latest/download/kjv.json
  mv "$tmp_file" "$repo_dir/data/kjv.json"
  trap - EXIT
fi

cd "$repo_dir"
docker compose up --build "$@"
