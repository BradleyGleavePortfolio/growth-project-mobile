#!/usr/bin/env bash
# Throwaway: Samsung 12's switches on a drawn Android phone: coach Home, a tap on "Today's brief", a picture and the log.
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

adb install -r try-app/app.apk || { say 'INSTALL FAILED'; exit 1; }
adb logcat -G 16M; adb logcat -c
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

adb shell am start -W -a android.intent.action.VIEW -d tgp://screenshot/06-coach-overview -n $APP/.MainActivity | grep -E 'Status|TotalTime' | tr -d '\r'
step coach-home "$(see 'win this week' 120000)
$TROUBLE"
step card-in-view '- scrollUntilVisible: {element: {id: coach-home-brief-card}, direction: DOWN, timeout: 60000, centerElement: true}'
step tap-the-card '- tapOn: {id: coach-home-brief-card}
- waitForAnimationToEnd: {timeout: 8000}'
for i in 1 2 3; do sleep 2; adb exec-out screencap -p > "$OUT/03-after-the-tap-$i.png"; done
step brief-is-open "$(see 'Thank you, Roman' 20000)
- assertNotVisible: \"[\\\\s\\\\S]*Something went wrong[\\\\s\\\\S]*\""
step thank-you '- tapOn: "Thank you, Roman"
- extendedWaitUntil: {visible: "[\\s\\S]*win this week[\\s\\S]*", timeout: 30000}'

adb logcat -d > "$OUT/log-all.txt"
adb logcat -d -b crash > "$OUT/log-crash.txt"
grep -E "FATAL EXCEPTION|Fatal signal|ANR in|ReactNativeJS|JavascriptException|TypeError|NoClassDefFound" "$OUT/log-all.txt" > "$OUT/log-app.txt"
crashes=$(grep -cE "Process: $APP|>>> $APP <<<" "$OUT/log-crash.txt")
say "crashes of the phone's own kind: $crashes"
say "the error page threw: $(grep -c 'BRIEF-TRY boundary' "$OUT/log-all.txt")"
cut -c1-3000 "$OUT/log-app.txt" | head -200
echo '--- the stack with our own names'
if [ -f try-app/app.map ]; then grep -hoE 'at .*(index\.android\.bundle|address at).*' "$OUT/log-app.txt" | head -40 > "$OUT/stack.txt"; npx metro-symbolicate try-app/app.map < "$OUT/stack.txt" | tee "$OUT/stack-named.txt"; fi
adb emu kill || true
[ "$crashes" = 0 ] || bad=1
exit $bad
