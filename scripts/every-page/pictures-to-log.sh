#!/usr/bin/env bash
# Throwaway, never merged. The pictures of this run, made small, and its lists, as lines of this run's own log (made-up people only).
set -uo pipefail
src=$1; d=$(mktemp -d); mkdir -p "$d/pics"
for f in "$src"/pics/*.png; do [ -f "$f" ] || continue; n=$(basename "$f" .png)
  if command -v sips > /dev/null; then sips -Z 1150 -s format jpeg -s formatOptions 50 "$f" --out "$d/pics/$n.jpg" > /dev/null 2>&1; else convert "$f" -resize x1150 -quality 50 "$d/pics/$n.jpg"; fi
done
for f in walk.json walk.md events.log fence.log server-tail.log console.log crash.txt api.log faults.log out.log; do [ -f "$src/$f" ] && head -c 6000000 "$src/$f" > "$d/$f"; done
for w in as-main joined; do [ -d "$src/$w" ] || continue; mkdir -p "$d/$w/pics"; for f in "$src/$w"/pics/*.png; do [ -f "$f" ] && convert "$f" -resize x1150 -quality 60 "$d/$w/pics/$(basename "$f" .png).jpg"; done; cp "$src/$w"/walk.* "$src/$w"/events.log "$d/$w/"; grep -iE 'audio|record|media|expo' "$src/$w/logcat.txt" 2> /dev/null | tail -300 > "$d/$w/logcat.txt"; done
tar -czf "$d.tgz" -C "$d" .
echo "PICTURES BEGIN $(ls "$d/pics" | wc -l) pictures, $(wc -c < "$d.tgz") bytes"
base64 < "$d.tgz" | tr -d '\n' | fold -w 8000 | sed 's/^/PIC /'
echo; echo 'PICTURES END'
