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

adb install -r try-app/app.apk || { say 'INSTALL FAILED'; exit 1; }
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

adb shell am start -W -n $APP/.MainActivity | tr -d '\r' | tee "$OUT/start.txt"
say "first start: $(grep TotalTime "$OUT/start.txt")"
for i in 1 2 3 4 5 6 7 8; do sleep 1; adb exec-out screencap -p > "$OUT/00-start-$i.png"; done
step home "$(see 'Message Sam' 120000)
$TROUBLE"
step home-end "$DOWN"
step train "$(tab Train)
$(see 'Start|of 4 done')
$TROUBLE"
step food "$(tab 'Log food')
$(see 'Oats with berries')
$TROUBLE"
step food-end "$DOWN"
step calendar "$(tab Calendar)
$(see 'Weekly call')
$TROUBLE"
step you "$(tab You)
$(see 'Your coach|Riley Hartwell')
$TROUBLE"
step you-end "$DOWN"
adb shell am force-stop $APP
adb shell am start -W -a android.intent.action.VIEW -d tgp://screenshot/05-messages -n $APP/.MainActivity | grep -E 'Status|TotalTime' | tr -d '\r'
step chat "$(see 'Traveling Thursday' 120000)
$TROUBLE"
step chat-typed '- tapOn: "Message text"
- inputText: "Can we swap the lunges for step ups this week?"
- extendedWaitUntil: {visible: "[\\s\\S]*step ups this week[\\s\\S]*", timeout: 30000}'
# A picture for the phone's library: one of its own glass, 2400 tall, so that the app has to make it small.
adb shell 'mkdir -p /sdcard/Pictures; screencap -p /sdcard/Pictures/one.png; content call --uri content://media --method scan_volume --arg external_primary' > /dev/null 2>&1
adb shell 'content query --uri content://media/external/images/media --projection _display_name:width:height' | tr -d '\r' | tee -a "$SUM"
step photo-sheet '- hideKeyboard
- tapOn: "Add photos"
- extendedWaitUntil: {visible: "Photo library", timeout: 30000}'
step photo-chooser "- tapOn: \"Photo library\"
- extendedWaitUntil: {visible: \"$ONE\", timeout: 60000}"
adb shell uiautomator dump /sdcard/w.xml > /dev/null 2>&1; adb pull /sdcard/w.xml "$OUT/chooser.xml" > /dev/null 2>&1
step photo-picked "- tapOn: {text: \"$ONE\", index: 0}
- tapOn: {text: \"(Add|Done|Select).*\", optional: true}
- extendedWaitUntil: {visible: \"Remove photo 1\", timeout: 60000}"
step photo-sent '- tapOn: "Send message"
- waitForAnimationToEnd: {timeout: 8000}'
adb shell am force-stop $APP
adb shell am start -W -a android.intent.action.VIEW -d tgp://screenshot/06-coach-overview -n $APP/.MainActivity | grep -E 'Status|TotalTime' | tr -d '\r'
step coach-home "$(see 'win this week' 120000)
$TROUBLE"
# page SLUG NAME 'words': a fresh start of the app on one page of the stand-in
page() {
  adb shell am force-stop $APP
  adb shell am start -W -a android.intent.action.VIEW -d "tgp://screenshot/$1" -n $APP/.MainActivity | grep -E 'Status|TotalTime' | tr -d '\r'
  step "$2" "$(see "$3" 120000)
$TROUBLE"
}
page 02-roman roman 'top of your food log'
page 03-workout workout 'Bench press'
page 07-shopping shopping 'Shopping list'
page 08-recipe recipe 'Salmon Rice Bowl'
page 09-book book 'Book a session'
page 10-program program 'Upper and lower, four weeks'
page 01-home home-again 'Message Sam'
step workout-start "$(tab Train)
- extendedWaitUntil: {visible: {id: train-start}, timeout: 60000}
- tapOn: {id: train-start}
$(see '8 exercises')
$TROUBLE"
step workout-live "- tapOn: {id: line-button}
$(see 'Set 1 of 3')
$TROUBLE"
step workout-set-done "- tapOn: {id: line-button}
$(see 'Start set 2')
$TROUBLE"
step workout-finished "- tapOn: {id: line-dots}
$(see 'Save for later')
- tapOn: {id: line-finish}
$(see 'Send to Sam')
$TROUBLE"
step workout-sent "- tapOn: {id: line-button}
$(see '2 of 4 done')
- extendedWaitUntil: {visible: {id: train-see}, timeout: 60000}
$TROUBLE"
step away-and-back '- pressKey: Home
- waitForAnimationToEnd
- launchApp: {stopApp: false}
- waitForAnimationToEnd'

# The same page on a phone that draws three dots to a point (most Samsungs); the one above draws 2.625 (Pixels).
adb shell wm density 480; sleep 5
page 01-home home-480 'Message Sam'
step workout-start-480 "$(tab Train)
- extendedWaitUntil: {visible: {id: train-start}, timeout: 60000}
- tapOn: {id: train-start}
$(see '8 exercises')
$TROUBLE"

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
