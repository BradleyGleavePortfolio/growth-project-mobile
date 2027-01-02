#!/usr/bin/env bash
# Throwaway, never merged. The stand-in on a Mac: Postgres 16 and the real server of version 13.
set -euo pipefail
HOMEBREW_NO_AUTO_UPDATE=1 HOMEBREW_NO_INSTALL_CLEANUP=1 brew install -q postgresql@16 > /tmp/brew.log 2>&1 || { tail -20 /tmp/brew.log; exit 1; }
PG_BIN="$(brew --prefix postgresql@16)/bin"; export PG_BIN PATH="$PG_BIN:$PATH"
(cd be && NODE_ENV=development npm ci --include=dev --no-audit --no-fund > /tmp/be.log 2>&1 || { tail -40 /tmp/be.log; exit 1; })
bash scripts/every-page/standin/up.sh "$PWD/be"
RP_W="$PWD/be" bash scripts/every-page/standin/srv.sh status || true
curl -sk --max-time 5 https://localhost:8443/supa/__rig/now; echo; curl -sk -o /dev/null -w "api through the front: %{http_code}\n" --max-time 5 https://localhost:8443/api/auth/signup-policy; echo "zone: TZ=${TZ:-} $(readlink /etc/localtime)"
which openssl; openssl version; openssl x509 -in scripts/every-page/standin/run/certs/ca.pem -noout -text | grep -A1 X509v3
curl -s --cacert scripts/every-page/standin/run/certs/ca.pem -o /dev/null -w "the front, trusted: %{http_code}\n" --max-time 5 https://localhost:8443/api/auth/signup-policy || true
security verify-cert -c scripts/every-page/standin/run/certs/server.pem -r scripts/every-page/standin/run/certs/ca.pem -p ssl -s localhost || true
