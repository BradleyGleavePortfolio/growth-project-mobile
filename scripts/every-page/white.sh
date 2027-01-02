#!/usr/bin/env bash
# white.sh <app.apk>, laps in LOOP_LAPS="name:by:pace:minutes:still|moving ...": a drawn Android phone, the app on it, the same pages again and again (loop.js), the whole log of the phone kept.
# The fence and the phone are those of android.sh.
set -uo pipefail
APK=$1; HERE=$(cd "$(dirname "$0")" && pwd); export WALK_OUT=$PWD/walk; mkdir -p "$WALK_OUT"; OUT=$WALK_OUT; APP=com.growthproject.app
export ANDROID_USER_HOME="$HOME/.android" ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
say() { echo "$(date -u +%T) $*" | tee -a "$OUT/console.log"; }
level=
for try in 36 35 34; do
  image="system-images;android-$try;google_apis;x86_64"
  yes 2>/dev/null | sdkmanager "$image" emulator platform-tools > "$OUT/sdk.log" 2>&1
  if [ -d "$ANDROID_HOME/system-images/android-$try/google_apis/x86_64" ]; then level=$try; break; fi
done
[ -n "$level" ] || { tail -20 "$OUT/sdk.log"; exit 1; }
# The fence: the phone asks this name server, and it knows two outside names only (the phone's own question whether there is a network). Every other
# name ends on the phone itself. Every name asked for is written down: the proof that the live server is not called.
sudo dnsmasq --listen-address=127.0.0.1 --bind-interfaces --no-resolv --no-hosts --address=/#/127.0.0.1 --server=/connectivitycheck.gstatic.com/127.0.0.53 --server=/www.google.com/127.0.0.53 --log-queries --log-facility="$OUT/dns.log"
sudo chmod 644 "$OUT/dns.log"
echo no | avdmanager create avd -n walk -k "$image" -d pixel_6 --force > /dev/null || exit 1
emulator -avd walk -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 3 -timezone Asia/Tashkent -dns-server 127.0.0.1 > "$OUT/emulator.log" 2>&1 &
phone=$!; sleep 10; kill -0 $phone 2>/dev/null || { cat "$OUT/emulator.log"; exit 1; }
timeout 600 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 3; done' || { tail -30 "$OUT/emulator.log"; exit 1; }
say "phone: Android $(adb shell getprop ro.build.version.release | tr -d '\r'), API $level, $(adb shell wm size | tr -d '\r'), $(adb shell wm density | tr -d '\r'), $(adb shell date | tr -d '\r')"
sleep 25
adb shell settings put global hide_error_dialogs 1
for host in api.trygrowthproject.com app.trygrowthproject.com api.stripe.com u.expo.dev backend-spring-lake-3890.fly.dev; do
  answer=$(adb shell "ping -c1 -W2 $host" 2>&1 | head -1)
  echo "$answer" | grep -qE '127\.0\.0\.1|::1|unknown host' || { say "The fence is open or cannot be read: $host: $answer. The app was not started."; exit 1; }
done
say 'fence: shut'
adb root; sleep 4; adb wait-for-device; say "this phone's shell is $(adb shell id -un | tr -d '\r')"
adb reverse tcp:8443 tcp:8443; adb install -r "$APK" || { say 'INSTALL FAILED'; exit 1; }
adb logcat -G 16M; adb logcat -b all -c; adb logcat -b all -v threadtime > "$OUT/log-everything.txt" & log=$!
switches() { for k in window_animation_scale transition_animation_scale animator_duration_scale; do adb shell settings put global $k "$1"; done; }
for lap in ${LOOP_LAPS:?}; do IFS=: read -r name by pace min what <<< "$lap"; l=$OUT/$name; mkdir -p "$l/pics"
  adb shell am force-stop $APP; adb shell settings put system font_scale 1.0; case $what in *still*) switches 0;; *) switches 1;; esac; sleep 8
  say "lap $name: $by, $pace, $min minutes, animations $(adb shell settings get global transition_animation_scale | tr -d '\r') (0 is off)"
  # gc: the phone cleans its memory four times a second (the app itself does it when the system asks with this signal), which stops its threads for a moment: seen just before two of the three empty pages
  gc=; case $what in *gc*) adb shell "while true; do p=\$(pidof $APP); [ -n \"\$p\" ] && kill -10 \$p; sleep 0.25; done" > /dev/null 2>&1 & gc=$!;; esac
  PHONE=android WALK_OUT=$l LOOP_BY=$by LOOP_PACE=$pace LOOP_MIN=$min timeout $((min * 60 + 420)) node "$HERE/walk.js" > >(tee "$l/console.log") 2>&1; rc=$?; sleep 1; [ -z "$gc" ] || kill $gc; adb shell "pkill -f 'kill -10'" 2> /dev/null; echo "memory cleaned: $(grep -c 'GC freed' "$OUT/log-everything.txt")"
  say "lap $name ended with $rc. $(cat "$l/opened.txt" 2> /dev/null || echo 'It wrote no count.')"
  bash "$HERE/pictures-to-log.sh" "$l" "$name"
done
kill $log; adb logcat -d -b crash > "$OUT/log-crash.txt"
echo "crashes of the app: $(grep -cE "Process: $APP|>>> $APP <<<" "$OUT/log-crash.txt")"; head -c 20000 "$OUT/log-crash.txt"
echo '--- the three sentences of the order, and the end of the app, counted in the whole log'
for w in 'handleHostException' 'WHITEPAGE: swallowed' 'updateProps.*Unable to find viewState' 'Unable to find viewState' 'addViewAt: Unable to find viewState' 'Mapped property node does not exist' 'GC freed'; do echo "COUNT $(grep -cE "$w" "$OUT/log-everything.txt") lines: $w"; done
echo '--- what React Native said of its own end'; grep -E 'handleHostException|WHITEPAGE|UIFrameGuarded|Unhandled SoftException|AppContext was destroyed' "$OUT/log-everything.txt" | cut -c1-500 | head -120
echo '--- warnings and errors of the app, by kind'; grep -E ' [WEF] ' "$OUT/log-everything.txt" | sed -E 's/^.{31,33} [WEF] //; s/[0-9]+/#/g' | cut -c1-200 | sort | uniq -c | sort -rn | head -60
gzip -9 "$OUT/log-everything.txt"; grep -E 'query\[' "$OUT/dns.log" | awk '{print $(NF-2)}' | sort | uniq -c | sort -rn | head -20
adb emu kill || true; grep -h 'ended with' "$OUT/console.log"; exit 0
