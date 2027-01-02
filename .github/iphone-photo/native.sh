#!/usr/bin/env bash
# Throwaway. The native half as the store gets it (release), for the simulator: native-app/
set -euo pipefail
npx expo prebuild --platform ios --clean --no-install
plist=$(find ios -name Expo.plist -not -path '*/Pods/*' | head -1)
/usr/libexec/PlistBuddy -c 'Set :EXUpdatesEnabled false' "$plist"
(cd ios; for pause in 60 120 240; do pod install && exit 0; sleep "$pause"; done; pod install)
workspace=$(find ios -maxdepth 1 -name '*.xcworkspace' | head -1)
xcodebuild -workspace "$workspace" -scheme "$(basename "$workspace" .xcworkspace)" \
  -configuration Release -sdk iphonesimulator -destination 'generic/platform=iOS Simulator' \
  -derivedDataPath "$RUNNER_TEMP/build" -jobs 3 ONLY_ACTIVE_ARCH=YES ARCHS="$(uname -m)" \
  CODE_SIGNING_ALLOWED=YES CODE_SIGN_STYLE=Manual CODE_SIGN_IDENTITY=- \
  > "$RUNNER_TEMP/xcodebuild.log" 2>&1 || { grep -E 'error:|\*\* ' "$RUNNER_TEMP/xcodebuild.log" | tail -40; tail -60 "$RUNNER_TEMP/xcodebuild.log"; exit 1; }
grep -c 'ExpoImageManipulator.*ImageManipulatorContext' "$RUNNER_TEMP/xcodebuild.log" || true
mkdir -p native-app
mv "$RUNNER_TEMP"/build/Build/Products/Release-iphonesimulator/*.app native-app/
cp ios/Pods/hermes-engine/destroot/bin/hermesc native-app/hermesc || true
