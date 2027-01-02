#!/usr/bin/env bash
# up.sh <folder of the server code, with its packages in it>: the made-up world and the real server, ready when this ends. Linux and macOS. Then: https://localhost:8443/api and /supa (trust run/certs/ca.pem).
set -euo pipefail
RP_W=$(cd "${1:?folder of the server code}" && pwd); export RP_W; cd "$(dirname "$0")"; . ./env.sh
[ -f "$RP_CERTS/ca.pem" ] || bash certs.sh "$RP_CERTS"
mkdir -p state
[ -f "$RP_W/dist/main.js" ] || node build.js
B=$(bash pg.sh bin); bash pg.sh start
"$B/psql" "postgresql://postgres@127.0.0.1:$RP_DB/postgres" -qc 'drop database if exists rp with (force)' -c 'create database rp'
"$B/psql" "$DIRECT_URL" -q -f "$RP_W/scripts/ci/supabase-shim.sql" > /dev/null 2>&1 || true
"$B/pg_restore" --no-owner --no-privileges --clean --if-exists -d "$DIRECT_URL" dump.pgc > state/restore.log 2>&1 || { grep -c 'error:' state/restore.log || true; head -20 state/restore.log; }
# the world was made on an older server: what this server's own migrations add comes on top
(cd "$RP_W" && npx prisma migrate deploy > "$RP/state/migrate.log" 2>&1) || { tail -20 state/migrate.log; exit 1; }
echo "migrations: $("$B/psql" "$DIRECT_URL" -Atc 'select count(*), max(migration_name) from _prisma_migrations')"
"$B/psql" "$DIRECT_URL" -q -v ON_ERROR_STOP=1 -f paused.sql
"$B/psql" "$DIRECT_URL" -qc 'analyze'
node -e 'const fs=require("fs");const p=JSON.parse(fs.readFileSync("people.json"));const t=new Date(Date.now()+5*36e5).toISOString().slice(0,10);for(const k of ["vars","varsDana"])(p[k]??={}).$today=t;const c=require("crypto");p.password="Aa1-"+c.randomBytes(9).toString("hex");const a=JSON.parse(fs.readFileSync("auth.json"));for(const u of Object.values(a.users))u.pw=c.createHash("sha256").update("rig"+p.password).digest("hex");fs.writeFileSync("state/auth.json",JSON.stringify(a));fs.writeFileSync("people.json",JSON.stringify(p,null,1))' # the day it is where these people live; their password, made anew in each run
bash srv.sh start
