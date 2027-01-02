#!/usr/bin/env bash
# Throwaway, never merged. The drawn phone of scripts/every-page/android.sh, with its fence, and proof.js on it.
set -uo pipefail
OUT=$PWD/proof; mkdir -p "$OUT"; export ANDROID_USER_HOME="$HOME/.android" ANDROID_AVD_HOME="$HOME/.android/avd"; mkdir -p "$ANDROID_AVD_HOME"
export PATH="$ANDROID_HOME/cmdline-tools/latest/bin:$ANDROID_HOME/emulator:$ANDROID_HOME/platform-tools:$PATH"
level=; for try in 36 35 34; do image="system-images;android-$try;google_apis;x86_64"; yes 2>/dev/null | sdkmanager "$image" emulator platform-tools > "$OUT/sdk.log" 2>&1
  [ -d "$ANDROID_HOME/system-images/android-$try/google_apis/x86_64" ] && { level=$try; break; }; done; [ -n "$level" ] || { tail -20 "$OUT/sdk.log"; exit 1; }
sudo dnsmasq --listen-address=127.0.0.1 --bind-interfaces --no-resolv --no-hosts --address=/#/127.0.0.1 --server=/connectivitycheck.gstatic.com/127.0.0.53 --server=/www.google.com/127.0.0.53 --log-queries --log-facility="$OUT/dns.log"; sudo chmod 644 "$OUT/dns.log"
echo no | avdmanager create avd -n proof -k "$image" -d pixel_6 --force > /dev/null || exit 1
emulator -avd proof -no-window -no-audio -no-boot-anim -no-snapshot -gpu swiftshader_indirect -memory 4096 -cores 3 -timezone Asia/Tashkent -dns-server 127.0.0.1 > "$OUT/emulator.log" 2>&1 &
phone=$!; sleep 10; kill -0 $phone 2>/dev/null || { cat "$OUT/emulator.log"; exit 1; }
timeout 600 adb wait-for-device shell 'while [ "$(getprop sys.boot_completed)" != 1 ]; do sleep 3; done' || { tail -30 "$OUT/emulator.log"; exit 1; }
echo "phone: Android $(adb shell getprop ro.build.version.release | tr -d '\r'), API $level"; sleep 25; adb shell settings put global hide_error_dialogs 1
for host in api.trygrowthproject.com app.trygrowthproject.com api.stripe.com u.expo.dev sentry.io; do answer=$(adb shell "ping -c1 -W2 $host" 2>&1 | head -1); echo "$answer" | grep -qE '127\.0\.0\.1|::1|unknown host' || { echo "The fence is open: $host: $answer"; exit 1; }; done; echo 'fence: shut'
adb reverse tcp:8443 tcp:8443; adb logcat -G 32M; adb logcat -c
# shellcheck disable=SC2086
timeout ${PROOF_SECONDS:-3000} node scripts/net-proof/proof.js $PROOF_PARTS 2>&1; rc=$?
adb logcat -d -b crash > "$OUT/crash.txt"; cp scripts/every-page/standin/state/api.log "$OUT/" 2> /dev/null
{ grep -oE 'query\[[A-Z]+\] [^ ]+' "$OUT/dns.log" | awk '{print $2}' | sort | uniq -c | sort -rn; } | head -30; adb emu kill || true
exit $rc
