#!/usr/bin/env bash
# Throwaway. embed.sh <entry file> <folder>: a copy of native-app with these pages, packed as the store build packs them (Hermes, optimized, no dev)
set -euo pipefail
rm -rf "$2"; cp -R native-app "$2"; app=$(find "$PWD/$2" -maxdepth 1 -name '*.app' | head -1)
npx expo export:embed --entry-file "$1" --platform ios --dev false --reset-cache --minify false --bundle-output "$RUNNER_TEMP/main.js" --assets-dest "$app" 2>&1 | tail -5
hermesc=node_modules/hermes-compiler/hermesc/osx-bin/hermesc; [ -x "$hermesc" ] || hermesc=native-app/hermesc
"$hermesc" -emit-binary -max-diagnostic-width=80 -O -w -out "$app/main.jsbundle" "$RUNNER_TEMP/main.js"
codesign --force --sign - --preserve-metadata=entitlements,identifier,flags "$app"
