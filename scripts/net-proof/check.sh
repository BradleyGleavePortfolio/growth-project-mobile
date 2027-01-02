#!/usr/bin/env bash
# Throwaway, never merged. What is in each of the three files: every entry of them searched, in the two ways Android writes words.
set -euo pipefail
cat app/build.txt
python3 - <<'P'
import zipfile
want = {'store': (0, 1), 'test': (1, 1), 'today': (1, 0)}
words = {'switch': ('growthproject/faultswitch', 'growthproject.faultswitch', 'made-up fault on the'), 'net': ('growthproject/enginerestart', 'growthproject.enginerestart')}
bad = False
for name, should in want.items():
    z = zipfile.ZipFile(f'app/{name}.apk'); found = {}
    for e in z.namelist():
        b = z.read(e).lower()
        for kind, list_ in words.items():
            n = sum(b.count(w.encode()) + b.count(w.encode('utf-16-le')) for w in list_)
            if n: found.setdefault(kind, {})[e] = n
    got = (int('switch' in found), int('net' in found)); bad |= got != should
    print(f'{name}.apk: {len(z.namelist())} entries searched; fault switch {found.get("switch", "not in it")}; engine-restart {found.get("net", "not in it")}; {"as it should be" if got == should else "NOT AS IT SHOULD BE"}')
raise SystemExit(bad)
P
mkdir -p out; tool=$(ls -d "$ANDROID_HOME"/build-tools/*/ | sort -V | tail -1)
for n in store today; do "$tool/aapt2" dump permissions app/$n.apk | sort > out/$n.permissions; "$tool/aapt2" dump xmltree --file AndroidManifest.xml app/$n.apk | grep -E 'E: |:name' | sed -E 's/ \(line=[0-9]+\)//' > out/$n.manifest; done
diff out/store.permissions out/today.permissions && echo "permissions: the same in the store file and in today's"
echo "parts of the app, today's file against the store file (only the fault switch of this test may differ):"; diff out/today.manifest out/store.manifest || true
