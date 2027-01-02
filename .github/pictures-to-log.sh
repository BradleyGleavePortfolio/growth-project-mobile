#!/usr/bin/env bash
# Throwaway: the pictures of this run, made small, and its lists, as lines of this run's own log (made-up people only).
# pictures-to-log.sh <folder>
set -uo pipefail
src=$1; d=$(mktemp -d)
for f in "$src"/*.png; do
  n=$(basename "$f" .png)
  if command -v sips > /dev/null; then sips -Z 1350 -s format jpeg -s formatOptions 55 "$f" --out "$d/$n.jpg" > /dev/null 2>&1
  else convert "$f" -resize 620x -quality 60 "$d/$n.jpg"; fi
done
for f in walk.json missing.txt steps.txt file.txt log-app.txt log-crash.txt stack.txt stack-named.txt; do [ -f "$src/$f" ] && head -c 300000 "$src/$f" > "$d/$f"; done
tar -czf "$d.tgz" -C "$d" .
echo "PICTURES BEGIN $(ls "$d" | wc -l) files, $(wc -c < "$d.tgz") bytes"
base64 < "$d.tgz" | tr -d '\n' | fold -w 4000 | sed 's/^/PIC /'
echo; echo 'PICTURES END'
