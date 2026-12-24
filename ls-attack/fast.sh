#!/usr/bin/env bash
set -uo pipefail
sudo apt-get install -y -q faketime > /dev/null 2>&1; L=$(ls /usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1)
rm -rf src/__tests__/zzls2
env LD_PRELOAD="$L" FAKETIME='@2026-12-24 12:00:00 x60' FAKETIME_DONT_FAKE_MONOTONIC=1 NO_FAKE_STAT=1 npx jest --ci --maxWorkers=100% --silent > "$RUNNER_TEMP/fast.txt" 2>&1; echo "exit $?"
sed -E 's/\x1b\[[0-9;]*m//g' "$RUNNER_TEMP/fast.txt" > "$RUNNER_TEMP/f2.txt"
grep -E '^FAIL |^Tests:|^Test Suites:' "$RUNNER_TEMP/f2.txt" | sort -u
echo "=== reds"; grep -A14 -E '^  ● [^C]' "$RUNNER_TEMP/f2.txt" | grep -E '^  ● |Expected|Received|^    [A-Za-z].*' | cut -c1-260 | head -700
