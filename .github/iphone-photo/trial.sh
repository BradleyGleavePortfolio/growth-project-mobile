#!/usr/bin/env bash
# Throwaway. trial.sh <folder with the app> <out folder>
set -uo pipefail
here=.github/iphone-photo; out=$2; mkdir -p "$out"; app=$(find "$PWD/$1" -maxdepth 1 -name '*.app' | head -1); APP=com.growthproject.app
sudo xcode-select -s /Applications/Xcode_26.3.app/Contents/Developer
sysctl -n hw.ncpu hw.memsize machdep.cpu.brand_string
mkdir -p files; cp $here/camera.jpg $here/gray.png files/; cp scripts/every-page/face-one.jpg files/drawn.jpg
sips -s format heic $here/camera.jpg --out files/camera.heic > /dev/null; sips -s format png -Z 2600 $here/camera.jpg --out files/shot.png > /dev/null
swift $here/ten.swift $here/camera.jpg files/ten.heic || echo 'no 10-bit picture'
for f in files/*; do sips -g pixelWidth -g pixelHeight -g orientation -g bitsPerSample -g format "$f" | tr '\n' ' '; echo; done
runtime=$(xcrun simctl list runtimes -j | python3 -c "import json,sys;r=[x for x in json.load(sys.stdin)['runtimes'] if x['isAvailable'] and x['platform']=='iOS' and any(d['identifier'].endswith('iPhone-16-Pro') for d in x['supportedDeviceTypes'])];print(sorted(r,key=lambda x:[int(p) for p in x['version'].split('.')])[-1]['identifier'])")
id=$(xcrun simctl create "trial-$RANDOM" com.apple.CoreSimulator.SimDeviceType.iPhone-16-Pro "$runtime"); echo "phone $id $runtime"
xcrun simctl boot "$id"; xcrun simctl bootstatus "$id" -b > /dev/null; xcrun simctl install "$id" "$app"
d="$(xcrun simctl get_app_container "$id" $APP data)/Documents/trial"; mkdir -p "$d"; cp files/* "$d/"
all='"camera.jpg","drawn.jpg","camera.heic","shot.png"'
phase() { # <name> <rounds> <minutes> <limit ms> <how many hogs> <busy> <files>
  local name=$1 hogs=() looked=0 end=$((SECONDS + $3 * 60 + 90))
  echo "{\"phase\":\"$name\",\"rounds\":$2,\"budget\":$(($3 * 60000)),\"limit\":$4,\"busy\":$6,\"files\":[$7]}" > "$d/plan.json"
  for ((i = 0; i < $5; i++)); do yes > /dev/null & hogs+=($!); done
  xcrun simctl launch "$id" $APP > /dev/null
  while ((SECONDS < end)); do
    grep -q ' DONE' "$d/$name.log" 2> /dev/null && break
    if ((looked < 2)) && [ "$(grep -c ' WAITING' "$d/$name.log" 2> /dev/null)" -gt "$looked" ]; then looked=$((looked + 1)); bash $here/look.sh "$name-$looked" "$out"; fi
    sleep 1
  done
  ((looked)) || bash $here/look.sh "$name-at-the-end" "$out"
  xcrun simctl terminate "$id" $APP; ((${#hogs[@]})) && { kill "${hogs[@]}"; wait "${hogs[@]}" 2> /dev/null; }
  cp "$d/$name.log" "$out/" 2> /dev/null || echo "$name: no log"
  python3 $here/count.py "$out/$name.log"
}
sleep 20
phase odd 2 2 20000 0 false '"ten.heic","gray.png"'
phase idle 20 9 20000 0 false "$all"
phase hogs3 20 4 20000 3 false "$all"
phase hogs9 20 4 20000 9 false "$all"
phase busy 20 3 20000 0 true "$all"
xcrun simctl shutdown "$id"
