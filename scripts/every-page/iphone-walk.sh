#!/usr/bin/env bash
# Throwaway, never merged. One iPhone, one walk.
set -uo pipefail
sudo xcode-select -s /Applications/Xcode_26.3.app/Contents/Developer
export PHONE=ios WALK_OUT="$PWD/walk" WALK_APP; WALK_APP=$(find "$PWD/walk-app" -maxdepth 1 -name '*.app' | head -1); ls -la walk-app;
if [ -n "${WALK_PLAIN_BARS:-}" ]; then /usr/libexec/PlistBuddy -c "Add :UIDesignRequiresCompatibility bool true" "$WALK_APP/Info.plist" && codesign --force --sign - --preserve-metadata=entitlements,identifier,flags "$WALK_APP"; echo "bars as before iOS 26: $(/usr/libexec/PlistBuddy -c "Print :UIDesignRequiresCompatibility" "$WALK_APP/Info.plist")"; fi
codesign -dv "$WALK_APP" 2>&1 | head -3
echo "the key of the plain bars in this app: $(/usr/libexec/PlistBuddy -c "Print :UIDesignRequiresCompatibility" "$WALK_APP/Info.plist" 2>&1)"
runtime=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;r=[x for x in json.load(sys.stdin)['runtimes'] if x['isAvailable'] and x['platform']=='iOS' and any(d['identifier'].endswith('iPhone-16-Pro') for d in x['supportedDeviceTypes'])];print(sorted(r,key=lambda x:[int(p) for p in x['version'].split('.')])[-1]['identifier'])")
WALK_DEVICE=$(xcrun simctl create every-page com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro "$runtime"); export WALK_DEVICE; echo "phone $WALK_DEVICE $runtime"
xcrun simctl boot "$WALK_DEVICE"; xcrun simctl bootstatus "$WALK_DEVICE" -b > /dev/null
xcrun simctl ui "$WALK_DEVICE" appearance light
[ -f scripts/every-page/standin/run/certs/ca.pem ] && export WALK_CA="$PWD/scripts/every-page/standin/run/certs/ca.pem"
[ -f scripts/every-page/standin/people.json ] && export WALK_PEOPLE="$PWD/scripts/every-page/standin/people.json"
xcrun simctl spawn "$WALK_DEVICE" log stream --level default --style compact --predicate 'process == "TGPFitness" AND (subsystem == "com.facebook.react.log" OR messageType == fault OR messageType == error)' > walk/phone.log 2>&1 &
# shellcheck disable=SC2086
node scripts/every-page/walk.js $(for l in $WALK_LISTS; do echo "scripts/every-page/$l"; done) 2>&1 | tee walk/console.log; rc=${PIPESTATUS[0]}
tail -c 400000 walk/phone.log | grep -vE 'nw_|boringssl|CFNetwork' > walk/crash.txt; find ~/Library/Logs/DiagnosticReports -name 'TGPFitness*' -exec head -c 60000 {} \; >> walk/crash.txt 2>/dev/null
ls scripts/every-page/standin/state/ 2>/dev/null; for f in scripts/every-page/standin/state/{api,faults,server,out}.log; do [ -f "$f" ] && { echo "== $f"; tail -c 300000 "$f"; }; done > walk/server-tail.log
echo "the fence:"; cat walk/fence.log; echo "--- pages opened"; cat walk/opened.txt 2>/dev/null || echo 'the walk wrote no count'
exit "$rc"
