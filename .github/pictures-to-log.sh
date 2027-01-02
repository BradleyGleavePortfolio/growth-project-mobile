#!/usr/bin/env bash
# Throwaway: the pictures of this run as lines of its own log (made-up people only), as wide as the phone's glass.
set -uo pipefail
src=$1; d=$(mktemp -d)
for f in "$src"/*-{calendar,calendar-end,start,live}.png; do [ -f "$f" ] && convert "$f" -resize '1080x>' -quality 82 "$d/$(basename "$f" .png).jpg"; done
for f in steps.txt file.txt log-app.txt log-crash.txt; do [ -f "$src/$f" ] && head -c 200000 "$src/$f" > "$d/$f"; done
tar -czf "$d.tgz" -C "$d" .
echo "PICTURES BEGIN $(ls "$d" | wc -l) files, $(wc -c < "$d.tgz") bytes"
base64 < "$d.tgz" | tr -d '\n' | fold -w 4000 | sed 's/^/PIC /'
echo; echo 'PICTURES END'
