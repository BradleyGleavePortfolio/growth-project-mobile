#!/usr/bin/env bash
# Throwaway. tolog.sh <folder>: what it holds, as lines of this run's own log (made-up people only)
COPYFILE_DISABLE=1 tar czf /tmp/o.tgz -C "$1" .; echo "PICTURES BEGIN $(wc -c < /tmp/o.tgz) bytes"; base64 < /tmp/o.tgz | tr -d '\n' | fold -w 8000 | sed 's/^/PIC /'; echo; echo 'PICTURES END'
