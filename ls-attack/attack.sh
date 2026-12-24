#!/usr/bin/env bash
# attack.sh ci|on : the same command as the check, on chosen suites
set -uo pipefail
MODE=$1; CD="$RUNNER_TEMP/jest"; export LS_LOG="$RUNNER_TEMP/ls.log"; : > "$LS_LOG"
SUITES=$(tr '\n' ' ' < ls-attack/suites.txt)
extra=(--passWithNoTests)
[ "$MODE" = on ] && extra=(--passWithNoTests --json --outputFile="$RUNNER_TEMP/on.json" --setupFilesAfterEnv '<rootDir>/jest.setup.js' '<rootDir>/.github/all-switches-on/switchesOn.setup.js')
run() { # label, jest words...
  local label=$1 log="$RUNNER_TEMP/run.txt" t0=$SECONDS; shift
  echo "=== LS $label"
  npm test --if-present -- "$@" --ci --maxWorkers=100% --cacheDirectory="$CD" "${extra[@]}" > "$log" 2>&1; local code=$?
  sed -E 's/\x1b\[[0-9;]*m//g' "$log" | grep -E '^(PASS|FAIL) |^  ● [^C]|^Tests:|^Test Suites:|^Time:|terminated by another|ran out of memory|retry limit|exitCode|LS-ENV|LS-ATTACK|SyntaxError|Cannot find module|●.*failed to run' | cut -c1-260 | awk '!s[$0]++' | head -${MAX:-140}
  echo "=== LS $label: exit $code, $((SECONDS-t0)) s"
}
m() { printf '%s' "<rootDir>/src/__tests__/zzls/$1"; }
run "1 whole app, cache empty" $SUITES
node ls-attack/break.js
run "2 app broken, cache warm" $SUITES
git checkout -- src; rm -f src/screens/community/LsAttackNote.tsx
run "3 app mended, cache warm" src/utils/__tests__/fastingAlert.test.ts src/screens/community/__tests__/D10CCoachHome.test.tsx src/__tests__/workoutSummaryC5.screen.test.tsx src/config/__tests__/declaredDependencies.test.ts src/services/__tests__/pushTapStack.test.tsx
export EXPO_PUBLIC_LS_ATTACK=one LS_WANT=one; run "4a switch one" --testMatch "$(m env.attack.js)"
export EXPO_PUBLIC_LS_ATTACK=two LS_WANT=two; run "4b switch two, same cache" --testMatch "$(m env.attack.js)"
for w in kill9 term oom; do run "5 $w" --testMatch "$(m $w.attack.js)" "$(m ok.attack.js)"; done
run "6 workers that start anew: 8 green fills, 8 red fills, 8 red once" --testMatch "$(m '*.memattack.js')"
echo "starts: $(wc -l < "$LS_LOG") of 24 suites; processes: $(awk '{print $3}' "$LS_LOG" | sort -u | wc -l); started twice: $(awk '{print $1}' "$LS_LOG" | sort | uniq -d | tr '\n' ' ')"; cat "$LS_LOG"
