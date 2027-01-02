#!/usr/bin/env bash
# Throwaway, never merged. The pictures of one lap, made small, and its lists, as lines of this run's own log (made-up people only): PIC-<lap> <base64 of a tar.gz>
# pictures-to-log.sh <folder> <lap>
set -uo pipefail
src=$1; lap=$2; d=$(mktemp -d); mkdir -p "$d/pics"
for f in "$src"/pics/*.png; do [ -f "$f" ] || continue; n=$(basename "$f" .png); convert "$f" -resize x1100 -quality 48 "$d/pics/$n.jpg"; done
for f in walk.json walk.md events.log fence.log server-tail.log console.log crash.txt api.log faults.log out.log logcat.txt; do [ -f "$src/$f" ] && head -c 6000000 "$src/$f" > "$d/$f"; done
tar -czf "$d.tgz" -C "$d" .
echo "PICTURES BEGIN $lap $(ls "$d/pics" | wc -l) pictures, $(wc -c < "$d.tgz") bytes"
base64 < "$d.tgz" | tr -d '\n' | fold -w 8000 | sed "s/^/PIC-$lap /"
echo; echo "PICTURES END $lap"
