#!/usr/bin/env bash
# android.sh <walk.apk> <list.jsonl> ... : a drawn Android phone, the app on it, every page of the lists opened (walk.js), the phone's own log kept.
# The stand-in (standin/up.sh) already answers on https://localhost:8443. WALK_LETTERS=1: letters at 130 percent.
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
adb shell settings put global hide_error_dialogs 1; adb shell settings put global window_animation_scale 0; adb shell settings put global transition_animation_scale 0
for host in api.trygrowthproject.com app.trygrowthproject.com api.stripe.com u.expo.dev backend-spring-lake-3890.fly.dev; do
  answer=$(adb shell "ping -c1 -W2 $host" 2>&1 | head -1)
  echo "$answer" | grep -qE '127\.0\.0\.1|::1|unknown host' || { say "The fence is open or cannot be read: $host: $answer. The app was not started."; exit 1; }
done
say 'fence: shut'
adb reverse tcp:8443 tcp:8443; adb install -r "$APK" || { say 'INSTALL FAILED'; exit 1; }
adb logcat -G 16M; adb logcat -c; adb logcat -v time > "$OUT/log-all.txt" & log=$!
# One lap after the other, each told at once in this log: WALK_LAPS="name:who:list:what ..."; what: letters, crawl, mic, joined (the file with a pull request joined in)
for lap in ${WALK_LAPS:?}; do IFS=: read -r name who list what <<< "$lap"; l=$OUT/$name; mkdir -p "$l"; say "lap $name"
  case $what in *joined*) adb install -r "$(dirname "$APK")/walk-1493.apk" || say 'SECOND INSTALL FAILED';; esac
  adb shell settings put system font_scale 1.0; export WALK_LETTERS= WALK_CRAWL= WALK_MIC=
  case $what in *letters*) WALK_LETTERS=1;; esac; case $what in *crawl*) WALK_CRAWL=${who%%,*};; esac; case $what in *mic*) WALK_MIC=1;; esac
  PHONE=android WALK_OUT=$l WALK_WHO=$who timeout 3000 node "$HERE/walk.js" $(for f in ${list//,/ }; do echo "$HERE/$f.jsonl"; done) 2>&1 | tee "$l/console.log"
  adb logcat -d -t 3000 2> /dev/null | grep -iE "audio|MediaRecorder|ReactNativeJS|FATAL|ANR" | tail -200 > "$l/logcat.txt"
  bash "$HERE/pictures-to-log.sh" "$l" "$name"
done
kill $log; adb logcat -d -b crash > "$OUT/log-crash.txt"
{ echo "crashes of the app: $(grep -cE "Process: $APP|>>> $APP <<<" "$OUT/log-crash.txt")"; echo "app did not answer: $(grep -c "ANR in $APP" "$OUT/log-all.txt")"; head -c 200000 "$OUT/log-crash.txt"; echo '--- errors the phone wrote'
  grep -E "FATAL EXCEPTION|Fatal signal|ANR in|E/ReactNativeJS|W/ReactNativeJS|JavascriptException|UnsatisfiedLinkError|NoClassDefFound|ExpoModules" "$OUT/log-all.txt" | cut -c1-500 | sort -k5 -u | head -400; } > "$OUT/crash.txt"
head -3 "$OUT/crash.txt" | tee -a "$OUT/console.log"
# names asked for, with how often: nothing of them left this machine but the two of the network question
{ echo '--- names the phone asked for'; grep -oE 'query\[[A-Z]+\] [^ ]+' "$OUT/dns.log" | awk '{print $2}' | sort | uniq -c | sort -rn; echo '--- asked again outside'; grep 'forwarded' "$OUT/dns.log" | awk '{print $(NF-2), $NF}' | sort | uniq -c; } > "$OUT/fence.log"; cat "$OUT/fence.log"
S=$HERE/standin/state; [ -d "$S" ] && { cp "$S/api.log" "$S/faults.log" "$S/out.log" "$OUT/" 2>/dev/null; { grep -E '"level":"error"|ERROR|Unhandled' "$S/server.log" | cut -c1-600 | tail -300; } > "$OUT/server-tail.log"; }
adb emu kill || true
exit 0
