import re, sys, collections
t = collections.OrderedDict()
for l in open(sys.argv[1], errors='replace'):
    m = re.match(r'\S+ (\S+) STEP (\S+ \S+) (answered in (\d+) ms ?(.*)|NO ANSWER.*|error after (\d+) ms: (.*))', l)
    if not m: continue
    a = t.setdefault(m[2], dict(ok=[], none=0, err=collections.Counter(), what=set()))
    if m[4]: a['ok'].append(int(m[4])); a['what'].add(m[5].strip()[:40])
    elif m[3].startswith('NO'): a['none'] += 1
    else: a['err'][m[7][:160]] += 1
print('==', sys.argv[1])
for k, a in t.items():
    ok = sorted(a['ok']); w = list(a['what'])[:2]
    print(f"{k:34} answered {len(ok):3}" + (f" middle {ok[len(ok)//2]} longest {ok[-1]} ms" if ok else '') + f" | no answer {a['none']} | errors {sum(a['err'].values())} {list(a['err'])[:2] or ''} {w}")
