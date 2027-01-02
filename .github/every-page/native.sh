#!/usr/bin/env bash
# The Android file as the store gets it (release, switches of the store profile), with three differences: its addresses are the stand-in on this
# machine, no update is ever asked for, and it trusts the certificate made here. Signed with a key made here. Result: app/app.apk, app/certs, app/debug.keystore.
set -euo pipefail
mkdir -p out app
export JAVA_HOME="${JAVA_HOME_17_X64:?no Java 17 on this machine}"
bash .github/every-page/certs.sh app/certs
npx expo prebuild --platform android --clean --no-install
main=android/app/src/main; manifest=$main/AndroidManifest.xml
sed -i 's/\(expo.modules.updates.ENABLED" android:value="\)true/\1false/' "$manifest"
grep -q 'expo.modules.updates.ENABLED" android:value="false"' "$manifest"
if grep -q networkSecurityConfig "$manifest"; then echo 'the app has a network config of its own now: look first'; exit 1; fi
sed -i 's/<application /<application android:networkSecurityConfig="@xml\/standin_network" /' "$manifest"
grep -q 'standin_network' "$manifest"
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
start=$SECONDS
(cd android && ./gradlew :app:assembleRelease --no-daemon --stacktrace -PreactNativeArchitectures=x86_64 \
  '-Dorg.gradle.jvmargs=-Xmx6g -XX:MaxMetaspaceSize=1g') > out/gradle.log 2>&1 \
  || { grep -nE -A6 '^e: |error:|FAILED|What went wrong' out/gradle.log | head -120; tail -60 out/gradle.log; df -h / | tail -1; exit 1; }
echo "gradle minutes: $(( (SECONDS - start) / 60 ))" | tee app/build.txt
cp android/app/build/outputs/apk/release/app-release.apk app/app.apk; cp android/app/debug.keystore app/debug.keystore
