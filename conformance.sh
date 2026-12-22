#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"
export PATH="$HOME/.blood/bin:$PATH"
port="${1:-8431}"
base="http://127.0.0.1:$port"

blood build pkg/oauth_example -o .blood/oauth_example
npm ci --prefix conformance --no-audit --no-fund
.blood/oauth_example "$port" &
server=$!
trap 'kill "$server"' EXIT
curl --silent --fail --noproxy '*' --retry 20 --retry-delay 1 --retry-connrefused \
  "$base/.well-known/oauth-authorization-server" >/dev/null

node conformance/mcp_client.mjs "$base"
node conformance/oauth_client.mjs "$base"
echo "conformance ok"
