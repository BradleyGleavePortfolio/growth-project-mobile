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
python3 - <<'P' | tee -a app/build.txt
# What is in each file, every entry of it searched, in the two ways Android writes words.
import zipfile
want = {'store': (0, 1), 'test': (1, 1), 'today': (1, 0)}
bad = False
for name, (switch, net) in want.items():
    z = zipfile.ZipFile(f'app/{name}.apk'); hits = {}
    for e in z.namelist():
        b = z.read(e).lower()
        for w in ('faultswitch', 'made-up fault', 'enginerestart'):
            n = b.count(w.encode()) + b.count(w.encode('utf-16-le'))
            if n: hits.setdefault(w, {})[e] = n
    print(f'{name}.apk: {len(z.namelist())} entries searched, found {hits or "nothing"}')
    bad |= bool(hits.get('faultswitch') or hits.get('made-up fault')) != bool(switch) or bool(hits.get('enginerestart')) != bool(net)
print('AS IT SHOULD BE' if not bad else 'NOT AS IT SHOULD BE')
raise SystemExit(bad)
P
"$ANDROID_HOME"/build-tools/*/aapt2 version 2>/dev/null | head -1 || true
tool=$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)
for n in store today; do "$tool/aapt2" dump permissions app/$n.apk | sort > out/$n.permissions; done; diff out/store.permissions out/today.permissions && echo 'permissions: the same in the store file and today' | tee -a app/build.txt
for n in store today; do "$tool/aapt2" dump xmltree --file AndroidManifest.xml app/$n.apk | grep -E 'E: |name' | grep -v faultswitch > out/$n.manifest; done; diff out/store.manifest out/today.manifest | tee -a app/build.txt || true
