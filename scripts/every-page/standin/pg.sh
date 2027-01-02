#!/usr/bin/env bash
# pg.sh start|stop: a database of its own
cd "$(dirname "$0")"; . ./env.sh
B=$(ls -d /usr/lib/postgresql/16/bin /opt/homebrew/opt/postgresql@16/bin /usr/local/opt/postgresql@16/bin 2>/dev/null | head -1); [ -n "$B" ] || { echo 'no PostgreSQL 16'; exit 1; }
me() { if [ "$(id -u)" = 0 ]; then su postgres -s /bin/bash -c "$1"; else bash -c "$1"; fi; }
pre=; [ -f "$RP_PG/clock.so" ] && pre="LD_PRELOAD=$RP_PG/clock.so RP_CLOCK=$RP_PG/clock.bin"
case $1 in
 start) mkdir -p "$RP_PG"; [ "$(id -u)" = 0 ] && chown postgres "$RP_PG"; chmod 700 "$RP_PG"
  [ -d "$RP_PG/data" ] || me "$B/initdb -D '$RP_PG/data' -A trust -U postgres -E UTF8 --locale=C > /dev/null"
  me "TZ=UTC $pre $B/pg_ctl -D '$RP_PG/data' -o '-p $RP_DB -k /tmp -c listen_addresses=127.0.0.1 -c fsync=off -c max_connections=150 -c shared_buffers=128MB -c max_wal_size=256MB' -l '$RP_PG/log' -w start" | tail -1;;
 stop) me "$B/pg_ctl -D '$RP_PG/data' -m fast stop" | tail -1;;
 bin) echo "$B";;
esac
