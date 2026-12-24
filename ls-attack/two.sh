#!/usr/bin/env bash
set -uo pipefail
CD="$RUNNER_TEMP/jest"; A=src/navigation/__tests__/chatCommunityM.test.tsx; B=src/navigation/__tests__/coachRowChatPushM.test.tsx
on=(--setupFilesAfterEnv '<rootDir>/jest.setup.js' '<rootDir>/.github/all-switches-on/switchesOn.setup.js')
run() { local label=$1; shift; echo "=== LS $label"; "$@" > "$RUNNER_TEMP/run.txt" 2>&1; local c=$?
  sed -E 's/\x1b\[[0-9;]*m//g' "$RUNNER_TEMP/run.txt" | grep -E '^(PASS|FAIL) |^ +✕ |^Tests:|^Test Suites:'; echo "=== LS $label: exit $c"; }
both() { run "$1, ci way" npm test --if-present -- --ci --verbose --maxWorkers=100% --cacheDirectory="$CD" --passWithNoTests $A $B
  run "$1, switches way" bash -c "set -a; . '$RUNNER_TEMP/sw.env'; set +a; npm test --if-present -- --ci --verbose --maxWorkers=100% --cacheDirectory='$CD' --passWithNoTests $A $B --setupFilesAfterEnv '<rootDir>/jest.setup.js' '<rootDir>/.github/all-switches-on/switchesOn.setup.js'"; }
: > "$RUNNER_TEMP/sw.env"; GITHUB_ENV="$RUNNER_TEMP/sw.env" node .github/all-switches-on/switches.js find | tail -2; echo "switches in the file: $(grep -c = "$RUNNER_TEMP/sw.env")"
both "whole"
sed -i 's/navigation\.dispatch({ \.\.\.StackActions\.popToTop(), target: community\.key });/void StackActions;/' src/navigation/CoachNavigator.tsx; git diff --stat | cat; both "only 02, no popToTop"; git checkout -- src
sed -i "s/typeof id === 'string' \&\& UUID\.test(id) ?/typeof id === 'number' \&\& UUID.test(id) ?/" src/screens/coach/MessagesScreen.tsx; git diff --stat | cat; both "only 03, the id of the tap refused"; git checkout -- src
