#!/usr/bin/env bash
# CI-only QA tools live in a separate dependency tree. Avoid npm reifying
# the locked Astro/Vitest application tree when installing test tools.
set -euo pipefail
: "${RUNNER_TEMP:?CI runner temp directory is required}"
prefix="$RUNNER_TEMP/quilt-qa"
mkdir -p "$prefix" scripts/node_modules
printf '{"private":true}\n' > "$prefix/package.json"
npm install --prefix "$prefix" --no-save --package-lock=false --no-audit --no-fund "$@"
for spec in "$@"; do
  name="${spec%%@*}"
  case "$name" in playwright|axe-core|lighthouse) ;; *) echo "Unexpected QA package: $name" >&2; exit 1;; esac
  test -d "$prefix/node_modules/$name"
  ln -sfnT "$prefix/node_modules/$name" "scripts/node_modules/$name"
done
