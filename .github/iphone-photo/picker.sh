#!/usr/bin/env bash
# Throwaway. picker.sh <folder with the app> <out folder>: the real library of the drawn iPhone, tapped by a UI test; once at rest, once with a busy machine
set -uo pipefail
here=$PWD/.github/iphone-photo; out=$PWD/$2; mkdir -p "$out"; app=$(find "$PWD/$1" -maxdepth 1 -name '*.app' | head -1); APP=com.growthproject.app
HOMEBREW_NO_AUTO_UPDATE=1 brew install -q xcodegen > /dev/null 2>&1; (cd $here/picker && xcodegen generate)
mkdir -p files; cp $here/camera.jpg files/; cp scripts/every-page/face-one.jpg files/drawn.jpg
sips -s format heic $here/camera.jpg --out files/camera.heic > /dev/null; sips -s format png -Z 2600 $here/camera.jpg --out files/shot.png > /dev/null
runtime=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;r=[x for x in json.load(sys.stdin)['runtimes'] if x['isAvailable'] and x['platform']=='iOS' and any(d['identifier'].endswith('iPhone-16-Pro') for d in x['supportedDeviceTypes'])];print(sorted(r,key=lambda x:[int(p) for p in x['version'].split('.')])[-1]['identifier'])")
id=$(xcrun simctl create "picker-$RANDOM" com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro "$runtime"); echo "phone $id $runtime"
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b > /dev/null; xcrun simctl install "$id" "$app"
for f in files/camera.jpg files/camera.heic files/shot.png files/drawn.jpg; do xcrun simctl addmedia "$id" "$f" && echo "in the library: $f"; done
d="$(xcrun simctl get_app_container "$id" $APP data)/Documents/trial"; mkdir -p "$d"
xcodebuild build-for-testing -project $here/picker/Picker.xcodeproj -scheme PickerUITests -destination "id=$id" -derivedDataPath "$RUNNER_TEMP/picker" > "$out/picker-build.log" 2>&1 || { tail -30 "$out/picker-build.log"; exit 0; }
lap() { # <name> <rounds> <hogs>
  echo "{\"phase\":\"$1\",\"rounds\":0,\"budget\":0,\"limit\":60000,\"files\":[],\"picker\":true}" > "$d/plan.json"; local hogs=()
  for ((i = 0; i < $3; i++)); do yes > /dev/null & hogs+=($!); done
  (while sleep 1; do grep -q ' WAITING' "$d/$1.log" 2> /dev/null && { bash $here/look.sh "$1" "$out"; break; }; done) & local w=$!
  TEST_RUNNER_ROUNDS=$2 xcodebuild test-without-building -project $here/picker/Picker.xcodeproj -scheme PickerUITests -destination "id=$id" -derivedDataPath "$RUNNER_TEMP/picker" -resultBundlePath "$RUNNER_TEMP/$1.xcresult" > "$out/$1-test.log" 2>&1
  kill $w 2> /dev/null; ((${#hogs[@]})) && { kill "${hogs[@]}"; wait "${hogs[@]}" 2> /dev/null; }
  grep -o 'PICK .*' "$out/$1-test.log" | cut -c1-200; cp "$d/$1.log" "$out/"; python3 $here/count.py "$out/$1.log"; grep -h 'PICKED' "$out/$1.log" | cut -c1-200 | head -8
  xcrun xcresulttool export attachments --path "$RUNNER_TEMP/$1.xcresult" --output-path "$RUNNER_TEMP/$1-att" > /dev/null 2>&1; n=0; for f in "$RUNNER_TEMP/$1-att"/*.png; do [ -f "$f" ] && ((n++ < 4)) && sips -Z 1000 -s format jpeg "$f" --out "$out/$1-$n.jpg" > /dev/null; done
}
lap picker-rest 12 0
lap picker-busy 8 6
xcrun simctl shutdown "$id"
