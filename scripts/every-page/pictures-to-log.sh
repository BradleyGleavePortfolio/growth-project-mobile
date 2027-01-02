#!/usr/bin/env bash
# Throwaway, never merged. The pictures of one lap, made small, and its lists, as lines of this run's own log (made-up people only): PIC-<lap> <base64 of a tar.gz>
# pictures-to-log.sh <folder> [<lap>]; without a lap the lines begin with PIC
set -uo pipefail
src=$1; lap=${2:-}; tag=PIC${lap:+-$lap}; d=$(mktemp -d); mkdir -p "$d/pics"
for f in "$src"/pics/*.png; do [ -f "$f" ] || continue; n=$(basename "$f" .png)
  if command -v sips > /dev/null; then sips -Z 1150 -s format jpeg -s formatOptions 50 "$f" --out "$d/pics/$n.jpg" > /dev/null 2>&1; else convert "$f" -resize x1100 -quality 48 "$d/pics/$n.jpg"; fi
done
for f in "$src"/pics/*bell*.png; do [ -f "$f" ] || continue; n=$(basename "$f" .png) # the bell close up, every dot of it
  if command -v sips > /dev/null; then sips -c 420 1206 --cropOffset 0 0 "$f" --out "$d/pics/$n-top.png" > /dev/null 2>&1; else convert "$f" -crop x420+0+0 +repage "$d/pics/$n-top.png"; fi
done
for f in walk.json walk.md life.md bars.md fell.txt opened.txt events.log fence.log server-tail.log console.log crash.txt api.log faults.log out.log logcat.txt; do [ -f "$src/$f" ] && head -c 6000000 "$src/$f" > "$d/$f"; done
COPYFILE_DISABLE=1 tar czf "$d.tgz" -C "$d" .
echo "PICTURES BEGIN ${lap:+$lap }$(ls "$d/pics" | wc -l) pictures, $(wc -c < "$d.tgz") bytes"
base64 < "$d.tgz" | tr -d '\n' | fold -w 8000 | sed "s/^/$tag /"
echo; echo "PICTURES END $lap"
