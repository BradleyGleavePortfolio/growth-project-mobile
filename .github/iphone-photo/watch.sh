#!/usr/bin/env bash
# Throwaway. watch.sh <events.log> <out folder>: each time the walk hands a picture over, look at the app's threads 6 and 40 seconds later
mkdir -p "$2"; n=0
while sleep 1; do
  c=$(grep -c 'the library hands over' "$1" 2> /dev/null || true)
  if [ "${c:-0}" -gt "$n" ]; then n=$c; sleep 6; bash .github/iphone-photo/look.sh "walk-$n-at-6s" "$2"; sleep 34; bash .github/iphone-photo/look.sh "walk-$n-at-40s" "$2"; fi
done
