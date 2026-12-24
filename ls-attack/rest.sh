#!/usr/bin/env bash
set -uo pipefail
CD="$RUNNER_TEMP/jest"
on=(--passWithNoTests --json --outputFile="$RUNNER_TEMP/on.json" --setupFilesAfterEnv '<rootDir>/jest.setup.js' '<rootDir>/.github/all-switches-on/switchesOn.setup.js')
run() { local label=$1 t0=$SECONDS; shift; echo "=== LS $label"; npm test --if-present -- "$@" --ci --maxWorkers=100% --cacheDirectory="$CD" "${on[@]}" > "$RUNNER_TEMP/run.txt" 2>&1; local c=$?
  sed -E 's/\x1b\[[0-9;]*m//g' "$RUNNER_TEMP/run.txt" | grep -E '^(PASS|FAIL) |^  ● [^C]|^Tests:|^Test Suites:|jest-haste-map|orrupt|rror: ' | cut -c1-230 | awk '!s[$0]++' | head -60; echo "=== LS $label: exit $c, $((SECONDS-t0)) s"; }
run "A back pages, whole" src/screens/client/__tests__/workoutPagesBack.test.tsx
node ls-attack/break.js > /dev/null
run "A back pages, broken" src/screens/client/__tests__/workoutPagesBack.test.tsx
git checkout -- src; rm -f src/screens/community/LsAttackNote.tsx
run "B two suites, lib is 1" src/__tests__/zzls2
rm src/__tests__/zzls2/a.test.js; echo "it('c', () => {});" > src/__tests__/zzls2/c.test.js
cp -p src/__tests__/zzls2/lib.js "$RUNNER_TEMP/lib.old"; echo "export const n = 2;" > src/__tests__/zzls2/lib.js; touch -r "$RUNNER_TEMP/lib.old" src/__tests__/zzls2/lib.js
run "B a taken away, c new, lib is 2 with the old time and size (b must be red)" src/__tests__/zzls2
echo "export const n = 1;" > src/__tests__/zzls2/lib.js
echo "cache files: $(find "$CD" -type f | wc -l)"; find "$CD" -type f | while read -r f; do s=$(stat -c %s "$f"); truncate -s $((s/2)) "$f"; done
run "C every file of the cache cut in half" src/__tests__/zzls2 src/screens/client/__tests__/workoutPagesBack.test.tsx
