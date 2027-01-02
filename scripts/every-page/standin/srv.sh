#!/usr/bin/env bash
# srv.sh start|stop|restart|status: the stand-ins (sign-in, files, outside services, the https front) and the real server. Only what its own pid files name is stopped.
cd "$(dirname "$0")"; . ./env.sh; mkdir -p state
if [ -f "$RP_PG/clock.so" ]; then export LD_PRELOAD_=$RP_PG/clock.so RP_CLOCK=$RP_PG/clock.bin; fi
halt() { local p; p=$(cat state/$1.pid 2>/dev/null) || return 0; kill "$p" 2>/dev/null; for _ in $(seq 40); do kill -0 "$p" 2>/dev/null || break; sleep .25; done; kill -9 "$p" 2>/dev/null; rm -f state/$1.pid; }
up() {
  LD_PRELOAD=${LD_PRELOAD_:-} nohup node sup.js > state/sup.out 2>&1 & echo $! > state/sup.pid; sleep 1
  [ -f state/server.log ] && mv state/server.log state/server.old.log
  (cd "$RP_W" && LD_PRELOAD=${LD_PRELOAD_:-} exec nohup node --max-old-space-size=1200 -r "$RP/pre.js" dist/main.js > "$RP/state/server.log" 2>&1) & echo $! > state/srv.pid
  for _ in $(seq 120); do curl -s --noproxy '*' -o /dev/null --max-time 2 "http://127.0.0.1:$RP_API/health" && break; kill -0 "$(cat state/srv.pid)" 2>/dev/null || { tail -40 state/server.log; exit 1; }; sleep 1; done; status; }
status() { echo "server $(curl -s --noproxy '*' -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$RP_API/readyz"), front $(curl -s --noproxy '*' --cacert "$RP_CERTS/ca.pem" --max-time 5 "https://localhost:$RP_FRONT/supa/__rig/now")"; }
case $1 in start) up;; stop) halt srv; halt sup;; restart) halt srv; halt sup; up;; status) status;; esac
