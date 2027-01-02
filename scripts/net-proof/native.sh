#!/usr/bin/env bash
# Throwaway, never merged. Three Android files out of one build folder, each as the store gets it (release, switches of the store profile, updates
# switched on), with three differences: its addresses are the stand-in on this machine, it trusts the certificate made here, the walk's hand is in it.
#   app/store.apk  this pull request, without the fault switch          app/test.apk  the same with the fault switch (modules/fault-switch)
#   app/today.apk  the fault switch without modules/engine-restart: phone main as it is today
set -euo pipefail
mkdir -p out app
export JAVA_HOME="${JAVA_HOME_17_X64:?no Java 17 on this machine}"
bash .github/every-page/certs.sh app/certs
npx expo prebuild --platform android --clean --no-install
main=android/app/src/main; manifest=$main/AndroidManifest.xml
grep -n 'expo.modules.updates' "$manifest"
sed -i 's#\(expo.modules.updates.EXPO_UPDATE_URL" android:value="\)[^"]*#\1https://localhost:8443/updates#' "$manifest"
grep -q 'expo.modules.updates.ENABLED" android:value="true"' "$manifest"; grep -q 'https://localhost:8443/updates' "$manifest"; if grep -q 'u.expo.dev' "$manifest"; then echo 'the real address of updates is still in it'; exit 1; fi
sed -i 's/<application /<application android:networkSecurityConfig="@xml\/standin_network" /' "$manifest"; grep -q standin_network "$manifest"
mkdir -p $main/res/xml $main/res/raw; cp app/certs/ca.pem $main/res/raw/standin_ca.pem
cat > $main/res/xml/standin_network.xml <<'X'
<?xml version="1.0" encoding="utf-8"?>
<network-security-config><base-config cleartextTrafficPermitted="false"><trust-anchors>
  <certificates src="system" /><certificates src="@raw/standin_ca" />
</trust-anchors></base-config></network-security-config>
X
rm android/app/debug.keystore
"$JAVA_HOME/bin/keytool" -genkeypair -keystore android/app/debug.keystore -storepass android -keypass android \
  -alias androiddebugkey -keyalg RSA -keysize 2048 -validity 30 -dname 'CN=Throwaway'
build() { # <name>
  local start=$SECONDS
  (cd android && ./gradlew :app:assembleRelease --no-daemon --stacktrace -PreactNativeArchitectures=x86_64 \
    '-Dorg.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g') > out/gradle-$1.log 2>&1 \
    || { grep -nE -A6 '^e: |error:|FAILED|What went wrong' out/gradle-$1.log | head -120; tail -60 out/gradle-$1.log; df -h / | tail -1; exit 1; }
  cp android/app/build/outputs/apk/release/app-release.apk "app/$1.apk"
  echo "$1: gradle minutes $(( (SECONDS - start) / 60 )), $(grep -cE '^w: .*engine-restart' out/gradle-$1.log || true) warnings in engine-restart" | tee -a app/build.txt
}
hold=$(mktemp -d); mv modules/fault-switch "$hold/"
build store
mv "$hold/fault-switch" modules/; build test
mv modules/engine-restart "$hold/"; build today
mv "$hold/engine-restart" modules/
