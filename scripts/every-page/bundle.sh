#!/usr/bin/env bash
# bundle.sh <folder with app.apk and debug.keystore> <out.apk>: this commit's own pages put into the finished native file, compiled as the store build
# compiles them (Hermes, release), signed with the throwaway key. Saves twenty minutes of native building.
set -euo pipefail
in=$(cd "$1" && pwd); out=$2; t=$(mktemp -d)
npx expo export:embed --platform android --dev false --minify false --entry-file index.ts --bundle-output "$t/index.android.bundle" --sourcemap-output "$t/packager.map" --assets-dest "$t/res" --reset-cache
hermesc=node_modules/hermes-compiler/hermesc/linux64-bin/hermesc; [ -x "$hermesc" ] || hermesc=node_modules/react-native/sdks/hermesc/linux64-bin/hermesc
mkdir -p "$t/z/assets"; "$hermesc" -w -emit-binary -max-diagnostic-width=80 -O -output-source-map -out "$t/z/assets/index.android.bundle" "$t/index.android.bundle"
if [ -n "${BUNDLE_ONLY:-}" ]; then ls -la "$t/z/assets"; cp "$t/z/assets/index.android.bundle" "$out"; rm -rf "$t"; exit 0; fi
node node_modules/react-native/scripts/compose-source-maps.js "$t/packager.map" "$t/z/assets/index.android.bundle.map" -o "$(dirname "$out")/index.map" || true
cp "$in/app.apk" "$t/a.apk"; zip -q -d "$t/a.apk" assets/index.android.bundle 'META-INF/*.SF' 'META-INF/*.RSA' 'META-INF/MANIFEST.MF' || true
rm -f "$t/z/assets/index.android.bundle.map"; (cd "$t/z" && zip -q -0 "$t/a.apk" assets/index.android.bundle)
tool=$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)
"$tool/zipalign" -f -P 16 4 "$t/a.apk" "$t/b.apk"
"$tool/apksigner" sign --ks "$in/debug.keystore" --ks-pass pass:android --key-pass pass:android --out "$out" "$t/b.apk"
rm -rf "$t"; ls -la "$out"
