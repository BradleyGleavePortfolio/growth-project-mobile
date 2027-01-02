#!/usr/bin/env bash
# Throwaway: opens the built app on a drawn Android phone, one picture for each page, then reads the phone's log.
set -uo pipefail
OUT=$PWD/try; mkdir -p "$OUT"
APP=com.growthproject.app
# One folder for the drawn phone: the tool that makes it and the one that starts it look in different places by themselves.
export ANDROID_USER_HOME="$HOME/.android" ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
SUM=$OUT/steps.txt; : > "$SUM"
say() { echo "$*" | tee -a "$SUM"; }

level=
for try in 36 35 34; do
  image="system-images;android-$try;google_apis;x86_64"
  yes 2>/dev/null | sdkmanager "$image" emulator platform-tools > "$OUT/sdk.log" 2>&1
  if [ -d "$ANDROID_HOME/system-images/android-$try/google_apis/x86_64" ]; then level=$try; break; fi
done
[ -n "$level" ] || { tail -20 "$OUT/sdk.log"; exit 1; }
echo no | avdmanager create avd -n try -k "$image" -d pixel_6 --force || exit 1
emulator -list-avds | grep -qx try || { echo 'The drawn phone was made, and the starter does not see it:'; find / -name 'try.ini' -not -path '/proc/*' 2>/dev/null; exit 1; }
emulator -avd try -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 4 -dns-server 127.0.0.1 > "$OUT/emulator.log" 2>&1 &
phone=$!
sleep 10; kill -0 $phone 2>/dev/null || { cat "$OUT/emulator.log"; exit 1; }
timeout 600 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 3; done' || { tail -30 "$OUT/emulator.log"; exit 1; }
say "phone: Android $(adb shell getprop ro.build.version.release | tr -d '\r'), API $level, $(adb shell wm size | tr -d '\r'), $(adb shell wm density | tr -d '\r')"
sleep 30 # the phone's own start
adb shell settings put global hide_error_dialogs 1 # a slow machine: a box of the phone itself must not cover the app

for host in api.trygrowthproject.com api.stripe.com u.expo.dev; do
  answer=$(adb shell "ping -c1 -W2 $host" 2>&1 | head -1)
  echo "$answer" | grep -qE '127\.0\.0\.1|::1|unknown host' || { say "The fence is open or cannot be read: $host: $answer. The app was not started."; exit 1; }
done
say 'fence: shut'

adb logcat -G 16M; adb logcat -c
adb logcat -v time > "$OUT/log-all.txt" & log=$! # all of it: the phone keeps only the last minutes
pid() { adb shell pidof $APP | tr -d '\r'; }
n=0; bad=0
# step NAME 'commands in the walker's language, one a line'
step() {
  local name before after ok
  n=$((n + 1)); name=$(printf '%02d-%s' $n "$1")
  printf 'appId: %s\n---\n%s\n' "$APP" "$2" > "$RUNNER_TEMP/$name.yaml"
  before=$(pid)
  if timeout 400 maestro --device emulator-5554 test "$RUNNER_TEMP/$name.yaml" > "$OUT/$name.log" 2>&1; then ok=found; else ok='NOT FOUND'; bad=1; fi
  sleep 1; adb exec-out screencap -p > "$OUT/$name.png"
  after=$(pid)
  [ "$before" = "$after" ] || ok="$ok, THE APP STARTED ANEW OR IS GONE (was $before, is $after)"
  say "$name: $ok"
}
see() { printf -- '- extendedWaitUntil: {visible: "[\\\\s\\\\S]*(%s)[\\\\s\\\\S]*", timeout: %s}\n' "$1" "${2:-60000}"; }
tab() { printf -- '- tapOn: "%s(,.*)?"\n' "$1"; }
TROUBLE='- assertNotVisible: "[\\s\\S]*([Dd]id not load|[Uu]navailable|[Tt]ry again|[Yy]ou are offline)[\\s\\S]*"'
DOWN='- repeat: {times: 5, commands: [{swipe: {start: "50%,70%", end: "50%,25%", duration: 250}}]}'
ONE='(Photo|Media|Screenshot).* (taken|created|on) .*' # a picture in the phone's own chooser


# page SLUG NAME 'words': a fresh start of the app on one page of the stand-in
page() {
  adb shell am force-stop $APP
  adb shell am start -W -a android.intent.action.VIEW -d "tgp://screenshot/$1" -n $APP/.MainActivity | grep -E 'Status|TotalTime' | tr -d '\r'
  step "$2" "$(see "$3" 120000)
$TROUBLE"
}
# start NAME: Home, Train, the first page of the workout
start() {
  page 01-home "$1-home" 'Message Sam'
  step "$1-start" "$(tab Train)
- extendedWaitUntil: {visible: {id: train-start}, timeout: 60000}
- tapOn: {id: train-start}
$(see '8 exercises')
$TROUBLE"
}
for v in after before; do
  adb uninstall $APP > /dev/null 2>&1
  adb install -r try-app/$v.apk || { say "INSTALL FAILED: $v"; exit 1; }
  adb shell wm size reset; adb shell wm density 420; adb shell settings put system font_scale 1.0; sleep 4
  page 01-home $v-420-home 'Message Sam'
  step $v-420-calendar "$(tab Calendar)
$(see 'Weekly call')
$TROUBLE"
  step $v-420-calendar-end '- swipe: {start: "50%,80%", end: "50%,45%", duration: 400}
- waitForAnimationToEnd'
  start $v-420
  if [ $v = after ]; then
    step $v-420-live "- tapOn: {id: line-button}
$(see 'Set 1 of 3')
$TROUBLE"
    adb shell settings put system font_scale 1.3; sleep 3
    start $v-420-large
    step $v-420-large-live "- tapOn: {id: line-button}
$(see 'Set 1 of 3')
$TROUBLE"
    adb shell settings put system font_scale 1.0; sleep 3
  fi
  for d in 450 480; do adb shell wm density $d; sleep 4; start $v-$d; done
  adb shell wm size 1440x3200; adb shell wm density 560; sleep 5; start $v-560
done
adb shell wm size reset; adb shell wm density reset

kill $log
adb logcat -d -b crash > "$OUT/log-crash.txt"
grep -E "FATAL EXCEPTION|Fatal signal|ANR in|ReactNativeJS|JavascriptException|UnsatisfiedLinkError|NoClassDefFound|ExpoModules" "$OUT/log-all.txt" > "$OUT/log-app.txt"
crashes=$(grep -cE "Process: $APP|>>> $APP <<<" "$OUT/log-crash.txt")
say "crashes of the app: $crashes"
say "app did not answer: $(grep -c "ANR in $APP" "$OUT/log-all.txt")"
head -60 "$OUT/log-crash.txt"; echo ---; cut -c1-300 "$OUT/log-app.txt" | head -120
adb shell dumpsys meminfo $APP | grep -E 'TOTAL PSS|TOTAL:' | tr -d '\r' | tee -a "$SUM"
adb emu kill || true
[ "$crashes" = 0 ] || bad=1
exit $bad
