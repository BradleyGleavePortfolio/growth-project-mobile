#!/usr/bin/env bash
set -uo pipefail
sudo apt-get install -y -q faketime > /dev/null 2>&1; L=$(ls /usr/lib/x86_64-linux-gnu/faketime/libfaketimeMT.so.1); echo "faketime: $L"
show() { sed -E 's/\x1b\[[0-9;]*m//g' | grep -E '^(PASS|FAIL) |^  ● [^C]|^Tests:|^Test Suites:|Expected: "?\{|Received: "?\{' | cut -c1-230 | awk '!s[$0]++' | head -60; }
fast() { env LD_PRELOAD="$L" FAKETIME="$1" FAKETIME_DONT_FAKE_MONOTONIC=1 NO_FAKE_STAT=1 npx jest --ci "${@:2}" 2>&1 | show; echo "exit ${PIPESTATUS[0]}"; }
env LD_PRELOAD="$L" FAKETIME='@2026-12-24 23:59:50 x600' FAKETIME_DONT_FAKE_MONOTONIC=1 node -e "const a=Date.now(),p=performance.now();setTimeout(()=>console.log('clock check: 1 real second =',Math.round((Date.now()-a)/1000),'s of the wall clock,',Math.round(performance.now()-p),'ms of the other'),1000)"
echo "=== LS clock x600: C5 of main, then of the head"; fast '@2026-12-24 23:59:50 x600' src/__tests__/zzMainC5.test.tsx; fast '@2026-12-24 23:59:50 x600' src/__tests__/workoutSummaryC5.screen.test.tsx
echo "=== LS clock x60000 (a day in 1.4 s): save for later of main, then of the head"; fast '@2026-12-24 23:59:50 x60000' src/navigation/__tests__/zzMainSaveForLater.test.tsx; fast '@2026-12-24 23:59:50 x60000' src/navigation/__tests__/loggerSaveForLater.nav.test.tsx
echo "=== LS head at 23:59:55 Los Angeles, plain speed"; TZ=America/Los_Angeles fast '@2026-12-24 23:59:55' src/navigation/__tests__/loggerSaveForLater.nav.test.tsx src/__tests__/workoutSummaryC5.screen.test.tsx
echo "=== LS scan, main's code and the head's, on the same changed files"
LS_DUMP="$RUNNER_TEMP/new.txt" npx jest --ci src/__tests__/zzScanNew.test.tsx -t LS-SCAN-DUMP 2>&1 | grep -E 'Tests:|Time:|●|rror' | head -20 &
LS_DUMP="$RUNNER_TEMP/old.txt" npx jest --ci src/__tests__/zzScanOld.test.tsx -t LS-SCAN-DUMP 2>&1 | grep -E 'Tests:|Time:|●|rror' | head -20 &
wait
wc -l "$RUNNER_TEMP/new.txt" "$RUNNER_TEMP/old.txt"; cmp "$RUNNER_TEMP/new.txt" "$RUNNER_TEMP/old.txt" && echo "SCAN SAME"; diff "$RUNNER_TEMP/new.txt" "$RUNNER_TEMP/old.txt" | cut -c1-300 | head -10
sort "$RUNNER_TEMP/new.txt" | grep -oE '\{"composer":(true|false),"list":(true|false)\}' | sort | uniq -c
