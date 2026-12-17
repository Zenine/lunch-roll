#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.bun/bin:$PATH"
bun run check
bun test
if [ -f src/client/main.ts ]; then bun run build:client; fi
python3 scripts/check_contrast.py
