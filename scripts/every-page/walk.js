// Throwaway, never merged. Opens every page of the lists on the phone that stands beside it and writes yes or no for each.
//   PHONE=ios|android WALK_OUT=<folder> WALK_PEOPLE=<people.json> node walk.js <list.jsonl> [<list.jsonl> ...]
// WALK_LETTERS=1 big letters; WALK_ONLY=Route,Route only these; WALK_CRAWL=coach,client afterwards every button, minutes in WALK_CRAWL_MIN.
'use strict';
const fs = require('node:fs'); const path = require('node:path');
const { cmd, wait } = require('./control'); const phone = require('./phone');
const OUT = path.resolve(process.env.WALK_OUT || 'walk'); fs.mkdirSync(path.join(OUT, 'pics'), { recursive: true });
const SET = process.env.WALK_SET || 'sam';
const people = process.env.WALK_PEOPLE && fs.existsSync(process.env.WALK_PEOPLE) ? JSON.parse(fs.readFileSync(process.env.WALK_PEOPLE, 'utf8')) : {};
const P = people[SET] || {};
const PASSWORD = people.password; // made by up.sh in this run, of the made-up people
const MAIL = { coach: P.coach?.email, client: P.threeWeeks?.email, quiet: P.quiet?.email, newclient: P.firstHour?.email, nocoach: people.nocoach?.[SET], noname: people.noname, noage: people.noage, newcoach: people.newcoach };
const VARS = { $coach: P.coach?.id, $code: P.coach?.code, $client: P.threeWeeks?.id, $quiet: P.quiet?.id, $newclient: P.firstHour?.id, $program: P.program, $package: P.paidPackage, $freePackage: P.welcomePackage, $space: P.space, $challenge: P.challenge, $workspace: P.workspace, ...(people.vars || {}) };
const fill = (x) => (typeof x === 'string' ? (x in VARS ? VARS[x] : x) : Array.isArray(x) ? x.map(fill) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, fill(v)])) : x);
const TROUBLE = /something went wrong|did not load|could(?:n.t| not)|unavailable|try again|you are offline|is not available right now|not sent|waiting to send|unexpected error|no connection|not found/i;
const LIVE = /trygrowthproject\.com|fly\.dev|supabase\.co|stripe\.com|posthog\.com|sentry\.io|expo\.dev|crisp\.chat|googleapis\.com/i;
const results = []; const seenRoutes = new Set(); let count = 0;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const quiet = (max = 15000, still = 600) => cmd('quiet', { max, still }, max + 20000);
const read = async () => (await cmd('read')).is;
const events = async () => (await cmd('events')).is || [];
const snap = async (name) => { const f = `${String(++count).padStart(3, '0')}-${name.replace(/[^\w-]+/g, '_').slice(0, 60)}.png`; phone.picture(path.join(OUT, 'pics', f)); return f; };
const save = () => { fs.writeFileSync(path.join(OUT, 'walk.json'), JSON.stringify(results, null, 1)); };
const leaf = (r) => r?.route?.[r.route.length - 1] ?? '(none)';
const allEvents = fs.createWriteStream(path.join(OUT, 'events.log'));
const keep = (who, page, ev) => { for (const e of ev) allEvents.write(`${new Date(e.at).toISOString().slice(11, 23)} ${who} ${page} ${e.kind} ${e.text.replace(/\n/g, ' ')}\n`); };

async function awake(ms = 120000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { const r = await cmd('read', {}, 15000); if (r.ok && r.is && (r.is.words.length || r.is.route.length)) return r.is; await wait(1000); } return null; }
async function restart() { phone.stop(); await wait(800); phone.start(); const r = await awake(); await quiet(); return r; }
async function step([what, a, b, c]) {
  a = fill(a); b = fill(b);
  if (what === 'tap') return cmd('tap', { what: a, nth: b ?? 0 });
  if (what === 'try') { await cmd('tap', { what: a }); return { ok: true }; }
  if (what === 'type') return cmd('type', { what: a, text: b });
  if (what === 'submit') return cmd('submit', { what: a });
  if (what === 'a11y') return cmd('a11y', { what: a, action: b, times: c ?? 1 });
  if (what === 'set') return cmd('set', { what: a, value: b });
  if (what === 'go') return cmd('go', { name: a, params: b });
  if (what === 'answer') return cmd('answer', { what: a });
  if (what === 'back') return cmd('back'); if (what === 'scroll') return cmd('end'); if (what === 'top') return cmd('top');
  if (what === 'fresh') return cmd('fresh'); if (what === 'restart') return { ok: !!(await restart()) };
  if (what === 'wait') { await wait(a); return { ok: true }; }
  if (what === 'see') { for (let i = 0; i < 40; i++) { const r = await read(); if (r && r.words.join(' \n ').toLowerCase().includes(String(a).toLowerCase())) return { ok: true }; await wait(500); } return { ok: false, error: 'never said: ' + a }; }
  return { ok: false, error: 'no such step: ' + what };
}
async function signIn(who) {
  phone.clean(); phone.start();
  let r = await awake(); if (!r) { log('!! the app never answered', who); await snap('no-start-' + who); return false; }
  await quiet();
  if (who === 'welcome') return true;
  const mail = MAIL[who]; if (!mail) { log('!! nobody is', who); return false; }
  for (const s of [['try', 'Log in'], ['wait', 900], ['type', 'Email', mail], ['type', 'Password', PASSWORD], ['wait', 500], ['tap', 'Sign in']]) { const a = await step(s); if (!a.ok) { log('!! sign-in', JSON.stringify(s), a.error, JSON.stringify((await read())?.words)); await snap('sign-in-stopped-' + who); return false; } }
  for (let i = 0; i < 60; i++) { r = await read(); if (r && !/SignIn|Login|Welcome/.test(leaf(r)) && (r.route.length > 1 || (i > 3 && r.route.length))) break; await wait(1000); }
  await quiet(30000);
  for (let i = 0; i < 4; i++) { r = await read(); if (r?.buttons.some((b) => /^skip( tips)?$/i.test(b.label || b.text))) { await step(['tap', 'Skip']); await quiet(5000); } else break; }
  r = await read(); log('signed in', who, r?.route?.join(' > ')); keep(who, 'sign-in', await events()); await snap('in-' + who);
  return r?.route?.length > 0;
}
/** What stands there now, in words of the list. */
function verdict(r, want, ev) {
  const why = []; const text = r.words.join(' | ');
  if (r.boundary || /something went wrong/i.test(text)) why.push('SOMETHING WENT WRONG');
  const t = r.words.find((w) => TROUBLE.test(w)); if (t && !why.length) why.push('says: ' + t.slice(0, 140));
  if (r.words.filter((w) => w.replace(/[^a-z0-9]/gi, '').length > 1).length < 3) why.push('EMPTY PAGE');
  if (want.route && !r.route.includes(want.route)) why.push(`stands on ${r.route.join(' > ') || 'nothing'}`);
  if (want.see && !text.toLowerCase().includes(String(fill(want.see)).toLowerCase())) why.push('words missing: ' + fill(want.see));
  const silent = [];
  for (const e of ev) { if (['FATAL', 'uncaught', 'unhandled', 'captured'].includes(e.kind) || (e.kind === 'console.error')) silent.push(e.kind + ' ' + e.text.slice(0, 700)); else if (e.kind === 'net' && /^(f:)?(\d+|FAILED) /.test(e.text) && (Number(e.text.split(' ')[0]) >= 400 || /^(0|FAILED) /.test(e.text))) silent.push('net ' + e.text.slice(0, 500)); else if (/^logger\.(error|warn)$/.test(e.kind)) silent.push(e.kind + ' ' + e.text.slice(0, 500)); }
  return { why, silent: [...new Set(silent)] };
}
async function look(who, want, started) {
  const settle = (await quiet(want.max ?? 15000)).is; const r = await read(); const ev = await events();
  if (!r) { const pic = await snap(`${who}-${want.route}-GONE`); results.push({ who, want: want.route, n: want.n, ok: false, why: ['THE APP STOPPED ANSWERING'], silent: ev.map((e) => e.kind + ' ' + e.text).slice(-8), pics: [pic], how: want.how }); save(); await restart(); return null; }
  const pics = [await snap(`${who}-${want.name || want.route || leaf(r)}`)];
  let all = [...r.words];
  if (r.scrolls && want.end !== false) { await cmd('end'); await quiet(5000, 400); const e = await read(); if (e) { all = [...new Set([...all, ...e.words])]; ev.push(...await events()); pics.push(await snap(`${who}-${want.name || want.route || leaf(r)}-end`)); } }
  const { why, silent } = verdict({ ...r, words: all }, want, ev); keep(who, want.route || leaf(r), ev);
  for (const e of ev) if (e.kind === 'net' && LIVE.test(e.text)) why.push('LIVE ADDRESS ' + e.text.slice(0, 100));
  const one = { who, want: want.route, n: want.n, name: want.name, ok: !why.length, why, silent, stands: r.route, params: r.params, alert: r.alert, seconds: started ? Math.round((Date.now() - started) / 100) / 10 : null, settle, pics, how: want.how, words: all.map((w) => w.slice(0, 200)).slice(0, 120), buttons: r.buttons.map((b) => b.label || b.text || '#' + b.id).slice(0, 60) };
  results.push(one); seenRoutes.add(who + ':' + leaf(r)); save();
  log(one.ok ? 'yes' : 'NO ', who, want.route || leaf(r), why.join(' ; '), silent.length ? `(${silent.length} silent: ${silent[0].slice(0, 160)})` : '');
  return r;
}
async function open(who, want) {
  const t0 = Date.now();
  await cmd('fresh'); await quiet(10000, 400); await events();
  for (const s of want.how || []) {
    let a = await step(s); if (!a.ok && !a.gone) { await quiet(8000); a = await step(s); }
    if (!a.ok) { const r = await read(); const ev = await events(); keep(who, want.route, ev); const pic = await snap(`${who}-${want.route}-STOPPED`); results.push({ who, want: want.route, n: want.n, name: want.name, ok: false, why: [`stopped at ${JSON.stringify(s)}: ${a.error}`], silent: verdict(r || { words: [], route: [] }, {}, ev).silent, stands: r?.route, pics: [pic], how: want.how, words: r?.words.slice(0, 80), buttons: r?.buttons.map((b) => b.label || b.text || '#' + b.id).slice(0, 60) }); save(); log('NO ', who, want.route, results.at(-1).why[0]); if (!r) await restart(); return; }
    await quiet(10000, 400);
  }
  await look(who, want, t0);
}
// The way in of a new person, from the first page to Home: sign-up, the mail, the consultation answered with what stands, the plan. One picture for each page.
const SUP = `http://127.0.0.1:${process.env.RP_SUP || 8761}`;
async function firstHour(code) {
  const who = 'firsthour'; const mail = `june${Date.now() % 1e6}@rig.test`; phone.clean(); phone.start(); if (!(await awake())) return; await quiet();
  const here = (name, more = {}) => look(who, { name, route: undefined, ...more }); const go = async (...s) => { const a = await step(s); if (!a.ok) { log('NO ', who, 'stopped at', JSON.stringify(s), a.error); await look(who, { name: 'stopped-at-' + s.join('-') }); } await quiet(12000, 500); return a.ok; };
  await here('1-welcome'); if (!(await go('tap', 'welcome-get-started'))) return; await here('2-role'); await go('try', 'role-choice-client'); await go('try', 'role-choice-continue'); await here('3-form');
  for (const [l, v] of [['Full name', 'June Avery'], ['Email', mail], ['Password', PASSWORD]]) if (!(await go('type', l, v))) return;
  if (code) { await go('try', 'invite-code-open'); await go('type', 'invite-code-input', code); await go('submit', 'invite-code-input'); await wait(1500); }
  await here('4-form-filled'); for (let i = 0; i < 3; i++) { await go('tap', 'create-account-submit'); await wait(1500); const r = await read(); if (r?.buttons.some((b) => b.id === 'verify-check')) break; }
  await here('5-inbox'); await fetch(`${SUP}/__rig/confirm?email=${encodeURIComponent(mail)}`); if (!(await go('tap', 'verify-check'))) return;
  await wait(4000); await quiet(30000); let last = '', same = 0;
  for (let i = 0; i < 45; i++) {
    const r = await read(); if (!r) { await look(who, { name: 'gone' }); return; } if (r.route.includes('HomeMain')) break;
    const sig = r.words.join('|'); if (sig === last) { if (++same > 2) { await look(who, { name: 'stands-still', see: 'the next page' }); return; } } else same = 0; last = sig;
    await here(`q${String(i).padStart(2, '0')}-${(r.words.find((w) => w.length > 8 && !/^#/.test(w)) || '').slice(0, 30)}`);
    const ids = new Set(r.buttons.filter((b) => !b.off).map((b) => b.id));
    if (r.buttons.some((b) => b.id === 'consent-checkbox')) await go('try', 'consent-checkbox');
    for (const w of ['Birth month', 'Birth day', 'Birth year', 'Height', 'Weight']) { const a = await step(['a11y', w, 'activate']); if (a.ok) await wait(300); }
    for (const o of ['fat_loss', 'light', 'female', 'beginner', 'never', 'no', '3', 'morning', 'gym', 'none', 'nothing']) for (const k of ['consult-option-', 'consult-chip-']) if (ids.has(k + o)) { await step(['tap', k + o]); await wait(400); }
    for (const o of ['consult-screening-none', 'consult-screening-no', 'consult-screening-clear']) if (ids.has(o)) { await step(['tap', o]); await wait(400); }
    await quiet(8000, 500); const n = await read(); if (n && n.words.join('|') !== sig && !n.buttons.some((b) => /consult-(continue|prepare|finish|macro-next)/.test(b.id) && !b.off) ) continue;
    const next = ['consult-prepare', 'consult-macro-next', 'consult-finish', 'consult-continue'].find((x) => n?.buttons.some((b) => b.id === x && !b.off));
    if (next) { await step(['tap', next]); await wait(next === 'consult-prepare' || next === 'consult-finish' ? 5000 : 500); } else for (const w of ['Begin my consultation', 'Continue', 'Next', 'Done', 'Skip']) { if (n?.buttons.some((b) => !b.off && (b.label || b.text) === w)) { await step(['tap', w]); break; } }
    await quiet(20000, 600);
  }
  await here('home', { route: 'HomeMain' }); for (const b of ['Skip', 'tour-story-next', 'tour-story-next', 'tour-story-next']) { const r = await read(); if (r?.buttons.some((x) => x.id === b || (x.label || x.text) === b)) { await step(['tap', b]); await quiet(6000); await here('tips-' + b); } }
  for (const t of ['WorkoutTab', 'Log', 'CalendarTab', 'MoreTab', 'CommunityTab']) { await go('go', t); await here('first-' + t); }
}
// Every button of every page, as far as the minutes reach: finds the pages the list forgot, and the questions and sheets over them.
const NOT = /sign out|log out|delete|remove|block|report|end (coaching|with)|leave|cancel (plan|coaching|member)|photo|picture|camera|scan|apple|health|google|facebook|open settings|turn on notif|allow|call |^\+?\d[\d ()-]{8,}$|start over|reset/i;
async function crawl(who, minutes) {
  const until = Date.now() + minutes * 60000; const queue = [[]]; const done = new Set(); const sheets = new Set(); let taps = 0;
  const walkTo = async (p) => { await cmd('fresh'); await quiet(8000, 400); for (const s of p) { const a = await step(['tap', s]); if (!a.ok) return null; await quiet(8000, 400); } return read(); };
  const keyOf = (r) => r.route.join('>');
  while (queue.length && Date.now() < until) {
    const p = queue.shift(); let r = await walkTo(p); if (!r) { if (!(await read())) await restart(); continue; }
    const here = keyOf(r) + '|' + (p.at(-1) || ''); if (done.has(here)) continue; done.add(here);
    const names = [...new Set(r.buttons.filter((b) => !b.off).map((b) => b.id || b.label || b.text))].filter((s) => s && !NOT.test(s)).filter((s) => { const b = r.buttons.find((x) => (x.id || x.label || x.text) === s); return !NOT.test(`${b.label} ${b.text}`); });
    const shape = (s) => s.replace(/[0-9a-f-]{20,}|\d+/g, '#'); const kinds = new Map(); // of twenty rows of one kind, two
    for (const s of names) { const k = shape(s); if ((kinds.get(k) || 0) >= 2) continue; kinds.set(k, (kinds.get(k) || 0) + 1);
      if (Date.now() > until) break;
      await events(); const a = await step(['tap', s]); taps++; if (a.gone) { await look(who, { route: 'after ' + s, how: [...p, s].map((x) => ['tap', x]) }); await walkTo(p); continue; } if (!a.ok) { r = await walkTo(p); if (!r) break; continue; }
      await quiet(8000, 400); const now = await read(); if (!now) { await look(who, { route: 'after ' + s, how: [...p, s].map((x) => ['tap', x]) }); await walkTo(p); continue; }
      const ev = await events(); const v = verdict(now, {}, ev); keep(who, 'tap ' + s, ev);
      const moved = keyOf(now) !== keyOf(r); const isNew = moved && !seenRoutes.has(who + ':' + leaf(now)); const sheet = !moved && now.words.length > 0 && now.words.filter((w) => !r.words.includes(w)).length > 2 && !sheets.has(keyOf(r) + s);
      if (isNew || v.why.length || v.silent.some((x) => /FATAL|uncaught|unhandled|captured|net 5/.test(x)) || sheet) { if (sheet) sheets.add(keyOf(r) + s); const how = [...p, s].map((x) => ['tap', x]); const pic = await snap(`${who}-crawl-${leaf(now)}-${s}`);
        results.push({ who, want: null, crawl: true, name: `${leaf(r)} / ${s}`, ok: !v.why.length, why: v.why, silent: v.silent, stands: now.route, params: now.params, alert: now.alert, pics: [pic], how, words: now.words.slice(0, 80), buttons: now.buttons.map((b) => b.label || b.text || '#' + b.id).slice(0, 50) }); save(); log(v.why.length ? 'NO ' : isNew ? 'new' : 'sheet', who, leaf(now), 'by', JSON.stringify(s), v.why.join(' ; ')); }
      if (moved) { seenRoutes.add(who + ':' + leaf(now)); if (p.length < 4) queue.push([...p, s]); }
      if (moved || sheet || now.alert) { r = await walkTo(p); if (!r) break; }
    }
  }
  log('crawl', who, taps, 'taps,', done.size, 'pages,', queue.length, 'left');
}
(async () => {
  const lists = process.argv.slice(2).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim().startsWith('{')).map((l) => { try { return JSON.parse(l); } catch (e) { throw new Error(f + ': ' + l.slice(0, 120) + ' ' + e.message); } }));
  const only = (process.env.WALK_ONLY || '').split(',').filter(Boolean); const whoOnly = (process.env.WALK_WHO || '').split(',').filter(Boolean); const want = lists.filter((x) => (!whoOnly.length || whoOnly.includes(x.who)) && (!only.length || only.includes(x.route) || only.includes(String(x.n))));
  if (process.env.WALK_LETTERS) phone.letters(true);
  const crawls = (process.env.WALK_CRAWL || '').split(',').filter(Boolean);
  for (const who of [...new Set([...want.map((x) => x.who), ...crawls])]) {
    if (!(await signIn(who))) { results.push({ who, want: 'sign-in', ok: false, why: ['nobody could sign in'], silent: (await events()).slice(-10).map((e) => e.kind + ' ' + e.text), pics: [] }); save(); continue; }
    for (const x of want.filter((y) => y.who === who)) { if (x.signIn) { await signIn(who); } await open(who, x); }
    if (crawls.includes(who)) await crawl(who, Number(process.env.WALK_CRAWL_MIN || 15));
  }
  if (process.env.WALK_FIRST_HOUR) { await firstHour(P.coach?.code); await firstHour(null); }
  save(); const no = results.filter((r) => !r.ok);
  log(`${results.length} looked at, ${results.length - no.length} yes, ${no.length} no`);
  fs.writeFileSync(path.join(OUT, 'walk.md'), results.map((r) => `| ${r.n ?? ''} | ${r.who} | ${r.want ?? r.name} | ${r.ok ? 'yes' : 'NO'} | ${(r.why || []).join('; ').replace(/\|/g, '/')} | ${(r.silent || []).length} | ${r.pics?.[0] ?? ''} |`).join('\n'));
  process.exit(0);
})().catch((e) => { console.error(e); save(); process.exit(1); });
