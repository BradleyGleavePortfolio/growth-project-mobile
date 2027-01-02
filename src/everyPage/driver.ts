// @ts-nocheck
/* Throwaway, never merged. A hand inside the app for the walk through every page: it asks the control server beside the phone
 * (localhost:8769) what to do next, does it through the app's own onPress / onChangeText / navigation, and tells what stands
 * on the page, every call with its answer, and every error the store build would keep silent. Made-up people only. */
import { ActionSheetIOS, Alert, Linking, Platform, Share } from 'react-native';

const CTRLS = [process.env.EXPO_PUBLIC_WALK_CTRL || 'http://localhost:8769', 'https://localhost:8443/__walk']; // the second way goes through the stand-in's own https door
let CTRL = CTRLS[0];
const g: any = globalThis;
let events: any[] = [];
let pending = 0;
let lastCommit = Date.now();
let alertNow: any = null;
const roots = new Set<any>();
const first: Record<string, string> = {};

const str = (x: any): string => {
  if (x == null) return String(x);
  if (x instanceof Error || (typeof x === 'object' && typeof x.message === 'string')) {
    return `${x.name || 'Error'}: ${x.message}${x.stack ? ' | ' + String(x.stack).split('\n').slice(0, 7).map((l: string) => l.trim()).join(' < ') : ''}`;
  }
  if (typeof x === 'object') { try { return JSON.stringify(x).slice(0, 700); } catch { return '[object]'; } }
  return String(x);
};
const say = (kind: string, ...what: any[]) => { events.push({ at: Date.now(), kind, text: what.map(str).join(' ').slice(0, 1800) }); if (events.length > 5000) events.shift(); };
g.__ep = say;

// React tells this hook of every commit, in a store build too.
g.__REACT_DEVTOOLS_GLOBAL_HOOK__ ??= { renderers: new Map(), supportsFiber: true, isDisabled: false, inject: () => 1, checkDCE: () => {}, onScheduleFiberRoot: () => {},
  onCommitFiberRoot: (_: any, root: any) => { roots.add(root); lastCommit = Date.now(); }, onCommitFiberUnmount: () => {}, onPostCommitFiberRoot: () => {}, setStrictMode: () => {} };

for (const level of ['error', 'warn']) { const was = console[level]; console[level] = (...a: any[]) => { say('console.' + level, ...a); was?.(...a); }; }
const handler = g.ErrorUtils?.getGlobalHandler?.();
g.ErrorUtils?.setGlobalHandler?.((e: any, fatal: boolean) => { say(fatal ? 'FATAL' : 'uncaught', e); if (!fatal) handler?.(e, fatal); });
g.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_: number, e: any) => say('unhandled', e), onHandled: () => {} });

// Every call of the app, with its answer.
const told = (m: string, url: string, status: any, t0: number, body: string) => say('net', `${status} ${m} ${url.slice(0, 400)} ${Date.now() - t0}ms${Number(status) >= 400 || !Number(status) ? ' ' + String(body || '').slice(0, 400) : ''}`);
const P = g.XMLHttpRequest.prototype;
const open = P.open, send = P.send;
P.open = function (m: string, url: any, ...r: any[]) { this.__e = { m, url: String(url) }; return open.call(this, m, url, ...r); };
P.send = function (...a: any[]) {
  const e = this.__e;
  if (e && !CTRLS.some((c) => e.url.startsWith(c))) {
    const t0 = Date.now(); pending++;
    this.addEventListener('loadend', () => { pending = Math.max(0, pending - 1); let b = ''; try { b = this.responseText; } catch { /* a picture */ } told(e.m, e.url, this.status, t0, b); });
  }
  return send.apply(this, a);
};
const wrapFetch = () => {
  const was = g.fetch;
  if (!was || was.__e) return;
  const f: any = async (u: any, o: any) => {
    const url = typeof u === 'string' ? u : u?.url ?? String(u); const m = o?.method ?? u?.method ?? 'GET'; const t0 = Date.now(); pending++;
    try { const r = await was(u, o); let b = ''; if (r.status >= 400) { try { b = await r.clone().text(); } catch { /* read once only */ } } told('f:' + m, url, r.status, t0, b); return r; }
    catch (x) { told('f:' + m, url, 'FAILED', t0, str(x)); throw x; }
    finally { pending = Math.max(0, pending - 1); }
  };
  f.__e = true;
  try { Object.defineProperty(g, 'fetch', { value: f, writable: true, configurable: true, enumerable: true }); } catch (x) { say('driver', 'fetch stays', x); }
};
const WS = g.WebSocket;
if (WS) { const W: any = function (url: string, ...r: any[]) { say('net', 'socket ' + String(url).split('?')[0]); return new WS(url, ...r); }; W.prototype = WS.prototype; Object.assign(W, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 }); g.WebSocket = W; }

// What leaves the app is written down and not opened; a question of the phone is answered by the walk.
try { Alert.alert = (title: any, msg?: any, buttons?: any) => { alertNow = { title, msg, buttons: buttons?.length ? buttons : [{ text: 'OK' }] }; say('alert', `${title} / ${msg ?? ''} / ${(buttons ?? []).map((b: any) => b.text).join(', ')}`); }; } catch (x) { say('driver', x); }
try { if (Platform.OS === 'ios' && ActionSheetIOS) ActionSheetIOS.showActionSheetWithOptions = (o: any, cb: any) => { alertNow = { title: o.title ?? '', msg: o.message, buttons: (o.options ?? []).map((text: string, i: number) => ({ text, onPress: () => cb(i) })) }; say('alert', `sheet ${o.title ?? ''} / ${(o.options ?? []).join(', ')}`); }; } catch (x) { say('driver', x); }
try { Linking.openURL = async (url: string) => { say('leaves', url); return true; }; } catch (x) { say('driver', x); }
try { Share.share = async (c: any) => { say('leaves', 'share', c); return { action: 'dismissedAction' }; }; } catch (x) { say('driver', x); }

// ── what stands on the page ──
const stands = () => {
  const nav = g.__nav; const on = new Set<string>(), all = new Set<string>(), names: string[] = []; let leaf: any = null;
  const s = nav?.isReady?.() ? nav.getRootState() : null;
  const every = (st: any) => st?.routes?.forEach((r: any) => { if (r.key) all.add(r.key); every(r.state); });
  every(s);
  let st: any = s; while (st?.routes) { const r = st.routes[st.index ?? st.routes.length - 1]; if (!r) break; on.add(r.key); names.push(r.name); leaf = r; st = r.state; }
  return { on, all, names, leaf };
};
const routeKeyOf = (p: any) => (typeof p?.onPress === 'function' ? undefined : p?.descriptor?.route?.key ?? (p?.navigation && ('header' in p || 'screen' in p) ? p.route?.key : undefined));
const flat = (s: any): any => (Array.isArray(s) ? Object.assign({}, ...s.map(flat)) : s && typeof s === 'object' ? s : {});
function walk(see: (f: any) => boolean | void) {
  const { on, all } = stands();
  const go = (f: any) => {
    for (; f; f = f.sibling) {
      const p = f.memoizedProps;
      if (f.tag === 22 && f.memoizedState) continue; // kept, not shown
      const key = f.tag === 6 ? undefined : routeKeyOf(p);
      if (key && all.has(key) && !on.has(key)) continue; // a page under this one
      if (f.tag === 5 && flat(p?.style).display === 'none') continue;
      if (see(f) !== false) go(f.child);
    }
  };
  for (const r of roots) go(r.current?.child);
}
const glyph = /[\ue000-\uf8ff]|[\u{f0000}-\u{10ffff}]/gu;
const own = (x: any) => (Platform.OS === 'web' && x.tag === 5 && !x.child && ['string', 'number'].includes(typeof x.memoizedProps?.children) ? String(x.memoizedProps.children) : null); // a browser keeps a lone text in its box
const inner = (f: any): string => { const out: string[] = []; const go = (x: any) => { for (; x; x = x.sibling) { const o = own(x); if (o !== null) out.push(o); else if (x.tag === 6) out.push(String(x.memoizedProps)); else go(x.child); } }; if (f.tag === 6) return String(f.memoizedProps); const o = own(f); if (o !== null) return o.replace(glyph, '').trim(); go(f.child); return out.join('').replace(glyph, '').replace(/\s+/g, ' ').trim(); };
const isTextHost = (f: any) => f.tag === 5 && (Platform.OS === 'web' ? f.memoizedProps?.dir === 'auto' : /Text$/.test(String(f.type)) && !/Input/.test(String(f.type)));
const words = (from?: any) => { const out: string[] = []; const see = (f: any) => { const t = f.memoizedProps; if (isTextHost(f)) { const s = inner(f); if (s) out.push(s); return false; } if (f.tag === 5 && /HeaderConfig/.test(String(f.type)) && t?.title && !t.hidden) out.push('# ' + t.title); if (f.tag === 5 && /TextInput|^input$|^textarea$/.test(String(f.type))) out.push(`[${t.value ?? t.text ?? t.defaultValue ?? ''}|${t.placeholder ?? ''}]`); if (f.tag === 6) { const s = String(t).replace(glyph, '').trim(); if (s) out.push(s); } return undefined; };
  if (from) { const go = (f: any) => { for (; f; f = f.sibling) if (see(f) !== false) go(f.child); }; go(from.child); } else walk(see); return out; };
const firstHost = (f: any): any => { if (f.tag === 5) return f; for (let c = f.child; c; c = c.sibling) { const h = firstHost(c); if (h) return h; } return null; };
function buttons() {
  const byHost = new Map<any, any>();
  walk((f) => {
    const p = f.memoizedProps;
    if (f.tag === 6 || f.tag === 5 || !p || typeof p.onPress !== 'function') return;
    const host = firstHost(f) ?? f;
    byHost.set(host, f); // the innermost one wins: the walk goes down
  });
  return [...byHost].map(([host, f]) => { const p = f.memoizedProps, h = host.memoizedProps ?? {}; const text = words(f).join(' ');
    return { f, id: p.testID ?? h.testID ?? '', label: p.accessibilityLabel ?? p['aria-label'] ?? h.accessibilityLabel ?? '', text, role: p.accessibilityRole ?? p.role ?? h.accessibilityRole ?? h.role ?? '', off: !!(p.disabled || p.accessibilityState?.disabled || h.accessibilityState?.disabled) }; });
}
const plain = (s: any) => String(s ?? '').replace(/[\u2018\u2019]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
function pick<T>(list: T[], want: string, of: (x: T) => string[], nth = 0): T | undefined {
  const w = plain(want);
  for (const test of [(s: string) => s === w, (s: string) => s.startsWith(w + ',') || s.startsWith(w + '.') || s.startsWith(w + ' '), (s: string) => s.includes(w)]) { const hit = list.filter((x) => of(x).some((s) => s && test(plain(s)))); if (hit.length) return hit[Math.min(nth, hit.length - 1)]; }
  return undefined;
}
const event = { nativeEvent: {}, persist() {}, preventDefault() {}, stopPropagation() {}, currentTarget: 0, target: 0 };
const inputs = () => { const out: any[] = []; walk((f) => { const p = f.memoizedProps; if (f.tag !== 6 && f.tag !== 5 && p && typeof p.onChangeText === 'function') { const i = out.findIndex((o) => o.host === firstHost(f)); const one = { f, host: firstHost(f), id: p.testID ?? '', label: p.accessibilityLabel ?? '', hint: p.placeholder ?? '' }; if (i >= 0) out[i] = one; else out.push(one); } }); return out; };
const scrolls = () => { const out: any[] = []; walk((f) => { const n = f.stateNode; if (f.tag === 1 && n && typeof n.scrollToEnd === 'function' && typeof n.getScrollResponder === 'function' && !f.memoizedProps.horizontal) out.push(f); }); return out; };

const DO: Record<string, (c: any) => any> = {
  read: () => { const { names, leaf } = stands(); const b = buttons(); let boundary = false; const ids = new Set<string>(); walk((f) => { const id = f.tag !== 6 && f.memoizedProps?.testID; if (typeof id === 'string') ids.add(id); if (id === 'error-boundary') boundary = true; });
    return { route: names, params: leaf?.params, words: words(), ids: [...ids], buttons: b.map(({ f, ...r }) => r), inputs: inputs().map(({ f, host, ...r }) => r), boundary, alert: alertNow && { title: alertNow.title, msg: alertNow.msg, buttons: alertNow.buttons.map((x: any) => x.text) }, scrolls: scrolls().length, pending, os: Platform.OS + ' ' + Platform.Version }; },
  tap: ({ what, nth }) => { const list = buttons(); const on = list.filter((b) => !b.off); const b = pick(on, what, (x) => [x.id, x.label, x.text], nth) ?? pick(list, what, (x) => [x.id, x.label, x.text], nth); if (!b) throw new Error('not there: ' + what); if (b.off) throw new Error('there, but switched off: ' + what); b.f.memoizedProps.onPress(event); return b.label || b.text || b.id; },
  tab: ({ what }) => { const all = buttons(); const b = pick(all.filter((x) => x.role === 'tab'), what, (x) => [x.text, x.label]) ?? all.filter((x) => plain(x.text) === plain(what)).pop(); if (!b) throw new Error('no such tab: ' + what); b.f.memoizedProps.onPress(event); return b.label || b.text; },
  type: ({ what, text }) => { const i = pick(inputs(), what, (x: any) => [x.id, x.label, x.hint]); if (!i) throw new Error('no field: ' + what); i.f.memoizedProps.onFocus?.(event); i.f.memoizedProps.onChangeText(text); return i.label || i.hint; },
  submit: ({ what }) => { const i = pick(inputs(), what, (x: any) => [x.id, x.label, x.hint]); i?.f.memoizedProps.onSubmitEditing?.({ nativeEvent: { text: i.f.memoizedProps.value } }); },
  a11y: ({ what, action, times = 1 }) => { let hit: any; const all: any[] = []; walk((f) => { const p = f.memoizedProps; if (f.tag !== 6 && p && typeof p.onAccessibilityAction === 'function') all.push(p); }); hit = pick(all, what, (p: any) => [p.testID, p.accessibilityLabel]); if (!hit) throw new Error('no wheel: ' + what); for (let i = 0; i < times; i++) hit.onAccessibilityAction({ nativeEvent: { actionName: action } }); },
  long: ({ what, nth = 0 }) => { const by = new Map<any, any>(); walk((f) => { const p = f.memoizedProps; if (f.tag !== 6 && f.tag !== 5 && p && typeof p.onLongPress === 'function') by.set(firstHost(f) ?? f, { p, t: words(f).join(' ') }); }); const hit: any = pick([...by.values()].reverse(), what, (x: any) => [x.p.testID, x.p.accessibilityLabel, x.t], nth); if (!hit) throw new Error('nothing to hold down: ' + what); hit.p.onLongPress(event); return hit.t.slice(0, 80); },
  // where a text stands on the glass, in points: words that are in the tree can still be drawn with no room at all
  box: ({ what }) => new Promise((ok, no) => { let hit: any = null; walk((f) => { if (isTextHost(f)) { if (!hit && plain(inner(f)).includes(plain(what))) hit = f; return false; } return undefined; }); if (!hit) return no(new Error('not there: ' + what)); const n = hit.stateNode; const el = n?.canonical?.publicInstance ?? n; const t = setTimeout(() => no(new Error('no size came')), 4000);
    if (el?.getBoundingClientRect && !el.measureInWindow) { clearTimeout(t); const b = el.getBoundingClientRect(); return ok({ x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) }); }
    const ui = g.nativeFabricUIManager; const ask = n?.node && ui?.measureInWindow ? (cb: any) => ui.measureInWindow(n.node, cb) : el?.measureInWindow ? (cb: any) => el.measureInWindow(cb) : null;
    if (!ask) { clearTimeout(t); return no(new Error('cannot be measured')); }
    ask((x: number, y: number, w: number, h: number) => { clearTimeout(t); ok({ x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) }); }); }),
  wheel: ({ what, value }) => { const all: any[] = []; walk((f) => { const p = f.memoizedProps; if (f.tag !== 6 && p && typeof p.onChange === 'function' && Array.isArray(p.values)) all.push(p); }); const p = pick(all, what, (x: any) => [x.label, x.testID]); if (!p) throw new Error('no wheel: ' + what); const v = (p as any).values.find((x: any) => String(x) === String(value) || ((p as any).format && String((p as any).format(x)) === String(value))); if (v === undefined) throw new Error('no such row on ' + what + ': ' + value); (p as any).onChange(v); },
  set: ({ what, value }) => { const all: any[] = []; walk((f) => { const p = f.memoizedProps; if (f.tag !== 6 && p && typeof p.onValueChange === 'function') all.push(p); }); const hit = pick(all, what, (p: any) => [p.testID, p.accessibilityLabel]); if (!hit) throw new Error('no switch: ' + what); hit.onValueChange(value); },
  go: ({ name, params }) => { if (!g.__nav?.isReady?.()) throw new Error('no navigator yet'); g.__nav.navigate(name, params); },
  back: () => { if (!g.__nav?.canGoBack?.()) return false; g.__nav.goBack(); return true; },
  hush: () => { alertNow = null; },
  // the marks of people on this page: whose, and whether the picture stands there or the initials
  faces: () => { const out: any[] = []; walk((f) => { const p = f.memoizedProps; if (f.tag === 5 || f.tag === 6 || !p || typeof p.name !== 'string' || typeof f.type !== 'function' || !(f.type.name === 'MonogramBadge' || ('tile' in p && ('personId' in p || 'avatarUrl' in p)))) return undefined; const uri = f.child?.memoizedProps?.source?.uri; out.push({ name: p.name, id: p.personId ?? null, picture: typeof uri === 'string' }); return false; }); return out; },
  // the photo library of the phone cannot be driven from in here: this drawn picture is its answer to the next question
  pick: async ({ b64, name }) => { const make = async () => { if (Platform.OS === 'web') return 'data:image/jpeg;base64,' + b64; const fs = require('expo-file-system/legacy'); const d = fs.cacheDirectory + 'ImagePicker/'; await fs.makeDirectoryAsync(d, { intermediates: true }).catch(() => {}); const to = d + Date.now() + '-' + name; await fs.writeAsStringAsync(to, b64, { encoding: 'base64' }); return to; };
    g.__pick = async () => { g.__pick = undefined; const uri = await make(); say('driver', 'the library hands over', name); return { canceled: false, assets: [{ uri, width: 900, height: 900, type: 'image', mimeType: 'image/jpeg', fileName: name, fileSize: Math.round(b64.length * 0.75) }] }; }; },
  // the phone's own bar at the top: its title, and where the first thing of the page under it begins
  bars: () => new Promise((ok) => { let bar: any = null; walk((f) => { if (f.tag === 5 && /HeaderConfig/.test(String(f.type))) bar = f; }); if (!bar) return ok(null); const p = bar.memoizedProps; if (p.hidden) return ok({ shown: false });
    const inBar = (f: any) => { for (let x = f.return; x; x = x.return) if (x === bar) return true; return false; }; const firsts: any[] = []; walk((f) => { if (isTextHost(f) && !inBar(f) && inner(f) && firsts.length < 8) firsts.push(f); });
    const out: any = { shown: true, title: p.title ?? '', translucent: !!p.translucent, noBack: !!p.hideBackButton, kids: words(bar), bottom: null, under: 9999, word: '' }; const t = setTimeout(() => ok(out), 3000); let left = firsts.length + 1; const one = () => { if (--left <= 0) { clearTimeout(t); ok(out); } };
    const size = (f: any, cb: any) => { const n = f.stateNode; const el = n?.canonical?.publicInstance ?? n; const ui = g.nativeFabricUIManager; if (n?.node && ui?.measureInWindow) ui.measureInWindow(n.node, cb); else if (el?.measureInWindow) el.measureInWindow(cb); else cb(0, 9999, 0, 0); };
    let page: any = bar; while (page && !(page.tag === 5 && /^RNS(Modal)?Screen$|ScreenContentWrapper/.test(String(page.type)))) page = page.return; // the page the bar belongs to
    let body: any = null; const seek = (f: any) => { for (; f && !body; f = f.sibling) { if (f.tag === 5 && /ScreenContentWrapper/.test(String(f.type))) body = f; else if (f !== bar) seek(f.child); } }; if (page) seek(page.child);
    if (body) size(body, (_x: number, y: number) => { out.bottom = Math.round(y); one(); }); else one();
    for (const f of firsts) size(f, (_x: number, y: number, _w: number, h: number) => { if (h > 0 && y < out.under) { out.under = Math.round(y); out.word = inner(f).slice(0, 40); } one(); }); }),
  // back to the first page of this navigator, with nothing open under it, as after a new start
  fresh: () => { alertNow = null; const nav = g.__nav; if (!nav?.isReady?.()) return; const s = nav.getRootState(); const kind = s.type + s.routeNames.join(); first[kind] ??= s.routes[s.index].name; const routes = s.type === 'tab' ? s.routeNames.map((name: string) => ({ name })) : [{ name: first[kind] }]; nav.dispatch({ type: 'RESET', payload: { index: Math.max(0, routes.findIndex((r: any) => r.name === first[kind])), routes }, target: s.key }); return first[kind]; },
  end: () => { const s = scrolls(); for (const f of s) { try { f.stateNode.scrollToEnd({ animated: false }); } catch (x) { say('driver', x); } } return s.length; },
  top: () => { for (const f of scrolls()) { try { f.stateNode.scrollTo({ y: 0, animated: false }); } catch (x) { say('driver', x); } } },
  answer: ({ what }) => { const a = alertNow; if (!a) throw new Error('no question stands'); const b = pick(a.buttons, what, (x: any) => [x.text]); if (!b) throw new Error('no such answer: ' + what); alertNow = null; (b as any).onPress?.(); },
  quiet: ({ max = 15000, still = 600 }) => new Promise((ok) => { const t0 = Date.now(); const look = () => { const now = Date.now(); if ((pending === 0 && now - lastCommit > still && now - t0 > 300) || now - t0 > max) ok({ ms: now - t0, pending, still: now - lastCommit }); else setTimeout(look, 100); }; look(); }),
  events: () => { const e = events; events = []; return e; },
};

const call = (path: string, body?: any) => new Promise<any>((ok, no) => { const x = new g.XMLHttpRequest(); x.open(body === undefined ? 'GET' : 'POST', CTRL + path); x.timeout = 40000; x.onload = () => { if (x.status !== 200) return no(new Error('control says ' + x.status)); try { ok(JSON.parse(x.responseText || 'null')); } catch (e) { no(e); } }; x.onerror = x.ontimeout = () => no(new Error('control is not there')); x.setRequestHeader('content-type', 'application/json'); x.send(body === undefined ? undefined : JSON.stringify(body)); });
(async () => {
  for (;;) {
    wrapFetch();
    try {
      const c = await call('/next');
      if (!c) continue;
      let r: any;
      try { if (!DO[c.do]) throw new Error('unknown: ' + c.do); r = { ok: true, is: (await DO[c.do](c)) ?? null }; } catch (e) { r = { ok: false, error: str(e).split(' | ')[0] }; }
      await call('/done?n=' + c.n, r);
    } catch { CTRL = CTRLS[(CTRLS.indexOf(CTRL) + 1) % CTRLS.length]; await new Promise((w) => setTimeout(w, 700)); }
  }
})();
say('driver', 'awake');
