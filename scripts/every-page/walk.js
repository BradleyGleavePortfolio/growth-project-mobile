// Throwaway, never merged. Opens every page of the lists on the phone that stands beside it and writes yes or no for each.
//   PHONE=ios|android WALK_OUT=<folder> WALK_PEOPLE=<people.json> node walk.js <list.jsonl> [<list.jsonl> ...]
// WALK_LETTERS=1 big letters; WALK_ONLY=Route,Route only these; WALK_CRAWL=coach,client afterwards every button, minutes in WALK_CRAWL_MIN.
'use strict';
const fs = require('node:fs'); const path = require('node:path');
const control = require('./control'); const { wait } = control; const phone = require('./phone');
let lost = false; // one command without an answer, and the next ones wait six seconds, not forty-five
const cmd = async (what, args, ms = 45000) => { const r = await control.cmd(what, args, lost ? Math.min(ms, 6000) : ms); lost = !!r.gone; return r; };
const OUT = path.resolve(process.env.WALK_OUT || 'walk'); fs.mkdirSync(path.join(OUT, 'pics'), { recursive: true });
const SET = process.env.WALK_SET || 'sam';
const people = process.env.WALK_PEOPLE && fs.existsSync(process.env.WALK_PEOPLE) ? JSON.parse(fs.readFileSync(process.env.WALK_PEOPLE, 'utf8')) : {};
const P = people[SET] || {};
const PASSWORD = people.password || ''; // made in each run by the stand-in, for its made-up people
const MAIL = { coach: P.coach?.email, client: P.threeWeeks?.email, quiet: P.quiet?.email, newclient: P.firstHour?.email, nocoach: people.nocoach?.[SET], noname: people.noname, noage: people.noage, newcoach: people.newcoach, paused: people.paused };
const VARS = { $coach: P.coach?.id, $code: P.coach?.code, $client: P.threeWeeks?.id, $quiet: P.quiet?.id, $newclient: P.firstHour?.id, $program: P.program, $package: P.paidPackage, $freePackage: P.welcomePackage, $space: P.space, $challenge: P.challenge, $workspace: P.workspace, ...((SET === 'dana' ? people.varsDana : people.vars) || {}), ...(P.vars || {}) };
const NAMES = { sam: ['Margaret Ellison', 'Owen Price', 'Hannah Reed', 'Sam Carter'], dana: ['Ruth Miller', 'Paul Jensen', 'Claire Novak', 'Dana Brooks'] }[SET] || [];
['$clientName', '$quietName', '$newclientName', '$coachName'].forEach((k, i) => { VARS[k] ??= NAMES[i]; });
const fill = (x) => (typeof x === 'string' ? (x in VARS ? VARS[x] ?? x : x) : Array.isArray(x) ? x.map(fill) : x && typeof x === 'object' ? Object.fromEntries(Object.entries(x).map(([k, v]) => [k, fill(v)])) : x);
const TROUBLE = /something went wrong|did not load|could(?:n.t| not)|unavailable|try again|you are offline|is not available right now|not sent|waiting to send|unexpected error|no connection|not found(?!\? enter)/i;
const LIVE = /trygrowthproject\.com|fly\.dev|supabase\.co|stripe\.com|posthog\.com|sentry\.io|expo\.dev|crisp\.chat|googleapis\.com/i;
const results = []; const seenRoutes = new Set(); let count = 0;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const quiet = (max = 15000, still = 600) => cmd('quiet', { max, still }, max + 20000);
const read = async () => (await cmd('read')).is;
const events = async () => (await cmd('events')).is || [];
const snap = async (name) => { const f = `${String(++count).padStart(3, '0')}-${name.replace(/[^\w-]+/g, '_').slice(0, 60)}.png`; await phone.picture(path.join(OUT, 'pics', f)); return f; };
const save = () => { fs.writeFileSync(path.join(OUT, 'walk.json'), JSON.stringify(results, null, 1)); };
const leaf = (r) => r?.route?.[r.route.length - 1] ?? '(none)';
const allEvents = fs.createWriteStream(path.join(OUT, 'events.log'));
const keep = (who, page, ev) => { for (const e of ev) allEvents.write(`${new Date(e.at).toISOString().slice(11, 23)} ${who} ${page} ${e.kind} ${e.text.replace(/\n/g, ' ')}\n`); };

const inFront = async (why) => { if (!phone.front) return true; for (let i = 0; i < 6; i++) { if (await phone.front()) return true; log('!! the app was not in front', why, '- started again'); await phone.start(); await wait(2500 + i * 1500); } return !!(await phone.front()); };
async function awake(ms = 120000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { await inFront('while it starts'); const r = await cmd('read', {}, 15000); if (r.ok && r.is && (r.is.words.length || r.is.route.length)) return r.is; await wait(1000); } return null; }
async function restart() { await phone.stop(); await wait(800); await phone.start(); const r = await awake(); await quiet(); return r; }
async function step([what, a, b, c]) {
  a = fill(a); b = fill(b);
  if (what === 'tap') return cmd('tap', { what: a, nth: b ?? 0 });
  if (what === 'tab') return cmd('tab', { what: a });
  if (what === 'try') { await cmd('tap', { what: a }); return { ok: true }; }
  if (what === 'type') return cmd('type', { what: a, text: b });
  if (what === 'submit') return cmd('submit', { what: a });
  if (what === 'a11y') return cmd('a11y', { what: a, action: b, times: c ?? 1 });
  if (what === 'long') return cmd('long', { what: a, nth: b ?? 0 });
  if (what === 'wheel') return cmd('wheel', { what: a, value: b });
  if (what === 'set') return cmd('set', { what: a, value: b });
  if (what === 'go') return cmd('go', { name: a, params: b });
  if (what === 'answer') return cmd('answer', { what: a });
  if (what === 'leave') { const t = await cmd('tap', { what: a }); return t.ok || process.env.PHONE === 'ios' ? t : cmd('back'); } // the page's own Back; on the other phones the arrow of the phone's bar
  if (what === 'back') return cmd('back'); if (what === 'scroll') return cmd('end'); if (what === 'top') return cmd('top');
  if (what === 'fresh') return cmd('fresh'); if (what === 'restart') return { ok: !!(await restart()) };
  if (what === 'wait') { await wait(a); return { ok: true }; }
  if (what === 'pic') { extra.push(await snap(`${a}`)); return { ok: true }; }
  if (what === 'tryanswer') { await cmd('answer', { what: a }); return { ok: true }; }
  if (what === 'one') { let r; for (const x of a) { r = await cmd('tap', { what: x }); if (r.ok) return r; } return r; }
  if (what === 'first') { const r = await read(); const b = r?.buttons.find((x) => !x.off && new RegExp('^\\D.*, \\d+ ' + a + '$').test(x.label)); return b ? cmd('tap', { what: b.label }) : { ok: false, error: 'nothing with ' + a }; }
  if (what === 'in') { const mail = MAIL[a]; for (const x of [['try', 'Log in'], ['wait', 900], ['type', 'Email', mail], ['type', 'Password', PASSWORD], ['wait', 500], ['tap', 'Sign in']]) { const q = await step(x); if (!q.ok) return q; } for (let i = 0; i < 40; i++) { const r = await read(); if (/HomeMain|CommandCenter/.test(leaf(r))) break; await wait(700); } await quiet(20000); await tipsAway(); return { ok: true }; }
  if (what === 'sets') { let done = 0; for (let i = 0; i < a; i++) { const r = await read(); if (!r) return { ok: false, gone: true, error: 'no answer from the app' }; if (!r.route.includes('ActiveWorkout')) break; const b = (x) => r.buttons.find((y) => !y.off && (y.label === x || y.text === x)); if (r.alert) { await cmd('answer', { what: r.alert.buttons.at(-1).text }); await wait(800); continue; } const w = ['Done', 'Skip rest', 'Skip', 'Next set', 'Next exercise', 'Next', 'Start next'].find(b) ?? r.buttons.find((y) => !y.off && /^(Start|Next) /.test(y.label || y.text) && !/workout/i.test(y.label || y.text))?.text; if (!w) { log('the sets end at', JSON.stringify(r.buttons.map((y) => y.label || y.text))); break; } await cmd('tap', { what: w }); if (w === 'Done') done++; await quiet(4000, 400); } log('sets done', done); return { ok: done > 2, error: `only ${done} sets could be marked done` }; }
  if (what === 'home') return { ok: await home(), error: 'the first page was not reached' };
  if (what === 'photo') return cmd('pick', { b64: face(a).toString('base64'), name: a }); // the phone's photo library cannot be driven from inside the app: this is what it will hand over at the next tap
  if (what === 'serversays') { let t = ''; for (let i = 0; i < 12; i++) { try { const s = await ask('GET', '/supa/__rig/login?email=' + encodeURIComponent(MAIL[a] || a)); t = JSON.stringify(await ask('GET', b, s.access_token)); if (t.includes(c)) return { ok: true }; } catch (e) { t = e.message; } await wait(2500); } return { ok: false, error: `the server does not say ${c}: ${t.slice(0, 700)}` }; }
  if (what === 'server') { try { await pictureOf(a, b); return { ok: true }; } catch (e) { return { ok: false, error: 'the server: ' + e.message }; } }
  if (what === 'face') { let is = []; let mine = []; for (let i = 0; i < 16; i++) { is = (await cmd('faces')).is || []; mine = is.filter((x) => x.id === a || x.name === b); if (mine.length && mine.every((x) => x.picture === c)) { log('faces', b, c ? 'picture' : 'initials', mine.length, 'times on', leaf(await read())); return { ok: true }; } await wait(700); } return { ok: false, error: (mine.length ? `${b} stands ${mine.filter((x) => x.picture !== c).length} of ${mine.length} times with ${c ? 'initials, not the picture' : 'the old picture'}` : `no mark of ${b} on this page`) + ` ${JSON.stringify(is).slice(0, 300)}` }; }
  if (what === 'pressed') { const k = await phone.press?.(a); return { ok: true, is: k }; }
  if (what === 'unsee') { for (let i = 0; i < 20; i++) { const r = await read(); if (r && !r.words.join(' \n ').toLowerCase().includes(String(a).toLowerCase())) return { ok: true }; await wait(500); } return { ok: false, error: 'still says: ' + a }; }
  if (what === 'see') { for (let i = 0; i < 40; i++) { const r = await read(); if (r && r.words.join(' \n ').toLowerCase().includes(String(a).toLowerCase())) return { ok: true }; await wait(500); } return { ok: false, error: 'never said: ' + a }; }
  return { ok: false, error: 'no such step: ' + what };
}
async function signIn(who) {
  let r = null;
  for (let i = 0; i < 3 && !r; i++) { if (i) log('!! the app never answered', who, '- once more from the beginning'); await phone.clean(); await wait(1500); await phone.start(); r = await awake(i ? 90000 : 120000); }
  if (!r) { log('!! the app never answered', who); await snap('no-start-' + who); return false; }
  await quiet();
  if (who === 'welcome' || /^new-/.test(who)) return true;
  const mail = MAIL[who]; if (!mail) { log('!! nobody is', who); return false; }
  for (const s of [['try', 'Log in'], ['wait', 900], ['type', 'Email', mail], ['type', 'Password', PASSWORD], ['wait', 500], ['tap', 'Sign in']]) { const a = await step(s); if (!a.ok) { log('!! sign-in', JSON.stringify(s), a.error, JSON.stringify((await read())?.words)); await snap('sign-in-stopped-' + who); return false; } }
  for (let i = 0; i < 60; i++) { r = await read(); if (r && !/^(Login|Welcome)$/.test(leaf(r)) && (r.route.length > 1 || (i > 3 && r.route.length))) break; await wait(1000); }
  await quiet(30000);
  for (let i = 0; i < 4; i++) { r = await read(); const sk = ['Skip tips', 'Skip'].find((w) => r?.buttons.some((b) => (b.label || b.text) === w)); if (sk) { await step(['tap', sk]); await quiet(5000); } else break; }
  r = await read(); log('signed in', who, r?.route?.join(' > ')); keep(who, 'sign-in', await events()); await snap('in-' + who);
  return r?.route?.length > 0 && !/^(Login|Welcome)$/.test(leaf(r));
}
/** What stands there now, in words of the list. */
function verdict(r, want, ev) {
  const why = []; const text = r.words.join(' | ');
  if (r.boundary || /something went wrong/i.test(text)) why.push('SOMETHING WENT WRONG');
  const t = r.words.find((w) => TROUBLE.test(w)); if (t && !why.length) why.push('says: ' + t.slice(0, 140));
  const l = r.words.find((w) => /^(loading|checking|getting)\b.*(…|\.\.\.)?$/i.test(w) && w.length < 40); if (l) why.push('still says: ' + l);
  if (r.words.filter((w) => w.replace(/[^a-z0-9]/gi, '').length > 1).length < 3 && !r.inputs?.length) why.push('EMPTY PAGE');
  if (want.route && !r.route.includes(want.route)) why.push(`stands on ${r.route.join(' > ') || 'nothing'}`);
  if (want.see && !text.toLowerCase().includes(String(fill(want.see)).toLowerCase())) why.push('words missing: ' + fill(want.see));
  const silent = [];
  for (const e of ev) { if (['FATAL', 'uncaught', 'unhandled', 'captured'].includes(e.kind) || (e.kind === 'console.error' && !/In HTML, |Invalid DOM|React does not recognize|non-boolean attribute|Unexpected text node/.test(e.text))) silent.push(e.kind + ' ' + e.text.slice(0, 700)); else if (e.kind === 'net' && /^(f:)?(\d+|FAILED) /.test(e.text) && (Number(e.text.split(' ')[0]) >= 400 || /^(0|FAILED) /.test(e.text))) silent.push('net ' + e.text.slice(0, 500)); else if (/^logger\.(error|warn)$/.test(e.kind)) silent.push(e.kind + ' ' + e.text.slice(0, 500)); }
  return { why, silent: [...new Set(silent)] };
}
async function look(who, want, started) {
  if (want.how && want.how[0]?.[0] !== 'way') { await quiet(8000); await tipsAway(); } // they can come while the page opens
  const settle = (await quiet(want.max ?? 15000)).is; const r = await read(); const ev = await events();
  if (!r) { const pic = await snap(`${who}-${want.route}-GONE`); results.push({ who, want: want.route, n: want.n, ok: false, why: ['THE APP STOPPED ANSWERING'], silent: ev.map((e) => e.kind + ' ' + e.text).slice(-8), pics: [pic], how: want.how }); save(); await restart(); return null; }
  const pics = [...extra, await snap(`${who}-${want.name || want.route || leaf(r)}`)];
  const bar = (await cmd('bars')).is ?? null; if (bar?.shown) { const hid = bar.bottom !== null && bar.under < bar.bottom - 1; fs.appendFileSync(path.join(OUT, 'bars.md'), `${hid ? 'LOOK' : 'ok'} | ${who} | ${want.name || want.route || leaf(r)} | ${leaf(r)} | title "${bar.title}" | in the bar: ${bar.kids.join(', ')} | bar ends at ${bar.bottom}, first words at ${bar.under}: ${bar.word} | ${bar.noBack ? 'no Back' : 'Back'} | ${pics.at(-1)}\n`); } // LOOK: words begin above the end of the bar (a chat that opens at its foot does that too)
  let all = [...r.words]; let fell = false;
  if (r.scrolls && want.end !== false) { fell = !!(await cmd('end')).gone; await quiet(5000, 400); const e = await read(); if (e) { all = [...new Set([...all, ...e.words])]; ev.push(...await events()); pics.push(await snap(`${who}-${want.name || want.route || leaf(r)}-end`)); } }
  const { why, silent } = verdict({ ...r, words: all }, want, ev); if (fell) why.unshift('THE APP STOPPED ANSWERING'); keep(who, want.route || leaf(r), ev);
  if (who === 'new-client' && r.ids?.includes('join-package')) { joinSeen = r.words.slice(-40).join(' | '); const b = await cmd('box', { what: 'coaching with' }); log('the page of the free package, its first line stands at', JSON.stringify(b.is ?? b.error), /is free/i.test(joinSeen) ? 'and says it is free' : 'and does NOT say it is free'); }
  if (want.iosIds && process.env.PHONE === 'ios') for (const id of want.iosIds) if (!r.ids?.includes(id)) why.push('not there: ' + id);
  if (want.box) { const b = await cmd('box', { what: fill(want.box) }); log('box', want.box, JSON.stringify(b.is ?? b.error)); if (b.is && (b.is.w < 24 || b.is.h < 8)) why.push(`drawn without room: ${want.box} ${JSON.stringify(b.is)}`); }
  for (const e of ev) if (e.kind === 'net' && LIVE.test(e.text)) why.push('LIVE ADDRESS ' + e.text.slice(0, 100));
  const one = { who, want: want.route, n: want.n, name: want.name, life: want.life, bar, faces: (await cmd('faces')).is ?? [], ok: !why.length, why, silent, stands: r.route, params: r.params, alert: r.alert, seconds: started ? Math.round((Date.now() - started) / 100) / 10 : null, settle, pics, how: want.how, words: all.map((w) => w.slice(0, 200)).slice(0, 120), buttons: r.buttons.map((b) => b.label || b.text || '#' + b.id).slice(0, 60) };
  results.push(one); seenRoutes.add(who + ':' + leaf(r)); save();
  log(one.ok ? 'yes' : 'NO ', who, want.route || leaf(r), why.join(' ; '), silent.length ? `(${silent.length} silent: ${silent[0].slice(0, 160)})` : '');
  if (r.boundary || !r.route.length && !/^new-/.test(who)) { log('a new start after that page'); await restart(); await tipsAway(); await events(); }
  return r;
}
const mailOf = (e) => new Promise((ok) => require('node:https').get({ host: 'localhost', port: Number(process.env.WALK_FRONT || 8443), path: '/supa/__rig/confirm?email=' + encodeURIComponent(e), rejectUnauthorized: false }, (r) => { r.resume(); r.on('end', () => ok(r.statusCode)); }).on('error', () => ok(0))); // the stand-in on this machine: the tap on the letter
const ask = (method, url, token, body, type = 'application/json') => new Promise((ok, no) => { const u = new URL(url, `https://localhost:${Number(process.env.WALK_FRONT || 8443)}`); const b = body === undefined ? null : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  const q = require('node:https').request({ host: 'localhost', port: u.port || 443, path: u.pathname + u.search, method, rejectUnauthorized: false, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(b ? { 'content-type': type, 'content-length': b.length } : {}) } }, (r) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => { const t = Buffer.concat(c).toString(); let is = t; try { is = JSON.parse(t); } catch { /* not json */ } r.statusCode < 300 ? ok(is) : no(new Error(`${method} ${u.pathname} ${r.statusCode} ${t.slice(0, 200)}`)); }); }); q.on('error', no); if (b) q.write(b); q.end(); });
const face = (f) => fs.readFileSync(path.join(__dirname, f));
async function pictureOf(who, file) { // the six addresses, as the other phone asks them
  const s = await ask('GET', '/supa/__rig/login?email=' + encodeURIComponent(MAIL[who] || who)); const t = s.access_token;
  if (!file) return ask('DELETE', '/api/me/profile-picture', t);
  const jpg = face(file); const l = await ask('POST', '/api/me/profile-picture/upload-url', t, { mime: 'image/jpeg', size_bytes: jpg.length }); await ask('PUT', l.upload_url, t, jpg, 'image/jpeg'); const o = await ask('PUT', '/api/me/profile-picture', t, { key: l.key });
  await ask('PATCH', '/api/me/profile-picture', t, { show_in_community: true }).catch(() => null); return o;
}
/** Back to the first page as a person gets there: what stands over the page is closed, the page's own way back, then the tab Home. */
async function home() {
  for (let i = 0; i < 12; i++) {
    const r = await read(); if (!r || r.boundary) { await restart(); continue; }
    if (r.alert) { const later = r.alert.buttons.find((x) => /^(save for later|leave|discard)/i.test(x)); await cmd(later ? 'answer' : 'hush', { what: later }); await quiet(5000, 400); continue; }
    const over = i < 6 && r.buttons.find((b) => /scrim$|sheet-close$|-close$/.test(b.id) || /^(close\b.*|cancel)$/i.test(b.label || b.text)); if (over) { await cmd('tap', { what: over.id || over.label || over.text }); await quiet(5000, 400); if (i < 3) continue; }
    if (/HomeMain|CommandCenter/.test(leaf(r))) return true;
    if (i > 7) { log('the first page was not reached by the page\'s own way back from', r.route.join(' > '), '- put back by the walk'); await cmd('fresh'); await quiet(8000, 400); continue; }
    const b = await cmd('back'); await quiet(6000, 400); if (!b.is) { await cmd('tab', { what: 'Home' }); await quiet(8000, 400); }
  }
  return false;
}
// The ways a page list cannot take: a new person from the first page to the first Home, every page looked at on the way.
const ANS = { G1: ['fat_loss'], B2: 'dob', B3: 'size', B4: 'goal', L: ['light', 'female', 0], T: ['beginner', 'never', 0], T3: ['yes', 'D:knee', 0], S: ['3', 'morning', 0], W: ['gym', 0], N: ['none', 'nothing', 0], P: ['!consult-screening-some', '!consult-tick-P4', '!consult-tick-P5', 0], P8: 'cont', C1: 'cont' };
const WHEELS = { B2: [['Birth month', 'May'], ['Birth day', 12], ['Birth year', 1964]], B3: [['Height', '5 ft 5 in'], ['Weight', '172 lb']], B4: [['Goal weight', '155 lb']] };
async function newPerson(who, role) {
  const mail = `walk-${role}-${Date.now()}@rig.test`; MAIL[who] = mail; const see = (name, route) => look(who, { name: `new-${role}-${name}`, route, how: [['way', role, name]] });
  const must = async (s) => { for (let i = 0; i < 12; i++) { const a = await step(s); if (a.ok) { await quiet(12000, 500); return true; } await wait(700); } await see('STOPPED at ' + JSON.stringify(s)); results.at(-1).ok = false; results.at(-1).why.unshift('the way in stopped at ' + JSON.stringify(s)); save(); return false; };
  const ways = [['Get started'], ['role-choice-' + role], ['Continue']];
  await see('welcome'); if (!await must(['tap', 'Get started'])) return; await see('role'); if (!await must(['tap', 'role-choice-' + role]) || !await must(['tap', 'role-choice-continue'])) return;
  for (const s of [['type', 'Full name', role === 'coach' ? 'Lena Ortiz' : 'Judith Hale'], ['type', 'Email', mail], ['type', 'Password', PASSWORD]]) if (!await must(s)) return;
  if (role === 'client' && VARS.$code) { await step(['tap', 'Have a coach code? You can add it now or later.']); await quiet(4000); await step(['type', 'Coach invite code', VARS.$code]); await quiet(6000); }
  { const r = await read(); if (role === 'coach' && r?.buttons.some((b) => /^I agree to the Terms/.test(b.label || b.text))) { await step(['tap', 'I agree to the Terms']); await quiet(3000); } }
  await see('form'); await step(['tap', 'Create account']); await quiet(20000);
  for (let i = 0; i < 3; i++) { const r = await read(); if (r?.ids.includes('create-account-verify')) break; await step(['tap', 'Create account']); await quiet(15000); }
  await see('verify'); await mailOf(mail); if (!await must(['tap', 'I verified my email'])) return; await wait(2500); await quiet(20000);
  let last = '';
  for (let i = 0; i < 45; i++) {
    const r = await read(); if (!r) { await see('gone'); return; }
    const q = r.ids.filter((x) => x.startsWith('consult-screen-')).pop()?.slice(15); const has = (x) => r.ids.includes(x) || r.buttons.some((b) => b.label === x || b.text === x);
    const k = r.ids.find((x) => /^coach-(consult|step)-K\w$/.test(x)); const here = q || k || r.ids.find((x) => /^wizard-step-\d-/.test(x))?.slice(0, 13) || leaf(r); const key = here + r.words.slice(0, 4).join();
    if (key === last) { await wait(1500); if (i > 40) break; } else await see(here);
    if (/HomeMain|CommandCenter/.test(leaf(r))) { await restart(); await see('home-again-after-a-new-start'); return; }
    if (key === last) { const n = (newPerson.stuck = (newPerson.stuck || 0) + 1); if (n > 4) { results.push({ who, want: 'new ' + role, ok: false, why: ['the way in stands still at ' + here], silent: [], pics: [] }); save(); return; } } else newPerson.stuck = 0;
    last = key;
    const go = async (...l) => { for (const s of l) { await step(s); await wait(250); } await quiet(20000); };
    if (q && WHEELS[q]) { for (const [w, v] of WHEELS[q]) { const a = await step(['wheel', w, v]); if (!a.ok) log('wheel', w, a.error); } await go(['tap', 'consult-continue']); }
    else if (q && Array.isArray(ANS[q])) { for (const v of ANS[q]) { if (v === 0) await go(['tap', 'consult-continue']); else if (v[0] === '!') await go(['tap', v.slice(1)]); else if (v.startsWith('D:')) await go(['tap', 'consult-detail-chip-' + v.slice(2)]); else { const a = await step(['tap', 'consult-option-' + v]); if (!a.ok) await step(['tap', 'consult-chip-' + v]); await wait(400); } } }
    else if (k) { const on = r.buttons.filter((b) => b.id && !b.off).map((b) => b.id); const to = on.filter((x) => /-(cta|continue|show-me-around)$/.test(x)).pop() || on.find((x) => /^(coach-consult-K\d-|k5-)/.test(x) && !/-(skip|preview)$/.test(x)) || on.filter((x) => /-later$/.test(x)).pop() || on.find((x) => /skip$/.test(x)); await go(['tap', to || 'Continue']); }
    else if (r.ids.includes('consent-checkbox')) await go(['tap', 'consent-checkbox'], ['tap', 'consult-continue']);
    else if (has('Begin my consultation')) await go(['tap', 'Begin my consultation']);
    else if (has('consult-prepare')) await go(['tap', 'consult-prepare'], ['wait', 5000]);
    else if (has('consult-macro-next')) await go(['tap', 'consult-macro-next']);
    else if (has('consult-finish')) await go(['tap', 'consult-finish'], ['wait', 3000]);
    else if (has('consult-continue')) await go(['tap', 'consult-continue']);
    else if (r.inputs.some((x) => /practice name/i.test(x.label)) && !r.words.some((w) => /Ortiz Strength/.test(w))) await go(['type', 'Practice name', 'Ortiz Strength'], ['tap', /wizard/.test(here) ? here + '-cta' : 'Continue']);
    else if (/^wizard-step/.test(here)) await go(['tap', here + '-cta']);
    else { let done = false; for (const w of ['Skip tips', 'Skip', 'Continue', 'Start', 'Not now', 'Do this later', 'Maybe later', 'Next', 'Done', 'Got it']) if (has(w)) { await go(['tap', w]); done = true; break; } if (!done) await wait(2500); }
  }
}
/** Roman's first pages over Home may come after the sign-in is called done: away with them before a page is looked at. */
async function tipsAway() { for (let i = 0; i < 3; i++) { const r = await read(); const b = (r?.buttons || []).map((x) => x.label || x.text); const w = b.includes('Skip tips') ? 'Skip tips' : b.includes('Skip') && r.ids?.includes('tour-story-next') ? 'Skip' : null; if (!w) return; await step(['tap', w]); await quiet(5000); } }
const gone = (r) => /no navigator yet|no answer from the app/.test((r?.why || []).join(' ')) || (r?.why || [])[0] === 'THE APP STOPPED ANSWERING';
async function open(who, want) {
  const at = results.length; await openOnce(who, want); const last = results.at(-1);
  if (want.way || results.length === at || !gone(last)) return;
  log('a new start, and', want.name || want.route, 'once more'); let r = await restart(); if (!r || !r.route.length) await signIn(who); await tipsAway();
  const before = results.pop(); await openOnce(who, want); const now = results.at(-1); if (now) { now.first = before.why; if (gone(now)) await restart(); } save();
}
async function openOnce(who, want) { extra = [];
  if (want.way) { await newPerson(who, want.way); return; }
  const t0 = Date.now();
  if (want.needs && !fill(want.needs).replace(/^\$.*/, '')) { results.push({ who, want: want.route, n: want.n, name: want.name, ok: null, why: ['not opened: nothing to open it with (' + want.needs + ')'], silent: [], pics: [] }); save(); return; }
  { const r = await read(); if (!r || r.boundary || (!r.route.length && !/^new-/.test(who))) { log('a new start before', want.route); await restart(); } }
  if (want.life) { if (!want.stay) await home(); } else await cmd('fresh');
  await quiet(10000, 400); await events();
  if (!want.stay) await tipsAway();
  for (const s of want.how || []) {
    let a = await step(s); if (!a.ok && !a.gone && !/^(see|unsee|face|server|serversays|sets)$/.test(s[0])) { await quiet(8000); a = await step(s); }
    if (!a.ok) { const r = await read(); const ev = await events(); keep(who, want.route, ev); const pic = await snap(`${who}-${want.life ? want.name : want.route}-STOPPED`); results.push({ who, want: want.route, n: want.n, name: want.name, ok: false, why: [`stopped at ${JSON.stringify(s)}: ${a.error}`], silent: verdict(r || { words: [], route: [] }, {}, ev).silent, stands: r?.route, life: want.life, pics: [...extra, pic], how: want.how, words: r?.words.slice(0, 80), buttons: r?.buttons.map((b) => b.label || b.text || '#' + b.id).slice(0, 60) }); save(); log('NO ', who, want.route, results.at(-1).why[0]); if (!r) await restart(); return; }
    await quiet(10000, 400);
  }
  await look(who, want, t0);
}
// Every button of every page, as far as the minutes reach: finds the pages the list forgot, and the questions and sheets over them.
const NOT = /share|export|csv|upload|sign out|log out|delete|remove|block|report|end (coaching|with)|leave|cancel (plan|coaching|member)|photo|picture|camera|scan|apple|health|google|facebook|open settings|turn on notif|allow|call |^\+?\d[\d ()-]{8,}$|start over|reset/i;
async function crawl(who, minutes) {
  const until = Date.now() + minutes * 60000; const queue = [[]]; const done = new Set(); const sheets = new Set(); let taps = 0;
  const walkTo = async (p) => { const r0 = await read(); if (!r0 || r0.boundary || !r0.route.length) await restart(); await cmd('fresh'); await quiet(8000, 400); for (const s of p) { const a = await step(['tap', s]); if (!a.ok) return null; await quiet(8000, 400); } return read(); };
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
  log('crawl', who, taps, 'taps,', done.size, 'pages,', queue.length, 'left'); return done.size;
}
let joinSeen = ''; let extra = [];
const END = Date.now() + Number(process.env.WALK_MINUTES || 600) * 60000;
(async () => {
  const lists = process.argv.slice(2).flatMap((f) => fs.readFileSync(f, 'utf8').split('\n').filter((l) => l.trim().startsWith('{')).map((l) => { try { return JSON.parse(l); } catch (e) { throw new Error(f + ': ' + l.slice(0, 120) + ' ' + e.message); } }));
  const whoOnly = (process.env.WALK_WHO || '').split(',').filter(Boolean); // only these people
  const only = (process.env.WALK_ONLY || '').split(',').filter(Boolean); const want = lists.filter((x) => !whoOnly.length || whoOnly.includes(x.who)).filter((x) => !only.length || only.includes(x.route) || only.includes(String(x.n)));
  if (process.env.WALK_LETTERS) await phone.letters(true);
  const crawls = (process.env.WALK_CRAWL || '').split(',').filter(Boolean);
  let crawled = 0;
  for (const who of [...new Set([...want.map((x) => x.who), ...crawls])]) {
    if (!(await signIn(who).catch((e) => { log('!! the sign-in fell over', who, e.message); return false; }))) { results.push({ who, want: 'sign-in', ok: false, why: ['nobody could sign in'], silent: (await events()).slice(-10).map((e) => e.kind + ' ' + e.text), pics: [] }); save(); continue; }
    for (const x of want.filter((y) => y.who === who)) { if (Date.now() > END) { results.push({ who, want: x.route, n: x.n, name: x.name, ok: null, why: ['not opened: no time left'], silent: [], pics: [] }); continue; } if (x.signIn) { await signIn(who); }
      try { await open(who, x); } catch (e) { log('!! the walk itself fell over at', x.route, e.message); results.push({ who, want: x.route, n: x.n, name: x.name, ok: false, why: ['the walk fell over: ' + e.message], silent: [], pics: [] }); save(); } }
    if (crawls.includes(who)) crawled += await crawl(who, Number(process.env.WALK_CRAWL_MIN || 15));
  }
  save(); const no = results.filter((r) => r.ok === false);
  log(`${results.length} looked at, ${results.filter((r) => r.ok).length} yes, ${no.length} no`);
  fs.writeFileSync(path.join(OUT, 'walk.md'), results.map((r) => `| ${r.n ?? ''} | ${r.who} | ${r.want ?? r.name} | ${r.ok ? 'yes' : r.ok === null ? 'not opened' : 'NO'} | ${(r.why || []).join('; ').replace(/\|/g, '/')} | ${(r.silent || []).length} | ${r.pics?.[0] ?? ''} |`).join('\n'));
  if (process.env.WALK_FREE) { results.push({ who: 'new-client', want: null, name: 'This package is free', ok: /is free/i.test(joinSeen), why: /is free/i.test(joinSeen) ? [] : ['the page of the free package was not met'], silent: [], pics: [] }); save(); log(results.at(-1).ok ? 'yes' : 'NO ', 'new-client This package is free'); }
  const lived = want.filter((x) => x.life); // a life: every step one line, yes or no
  for (const name of [...new Set(lived.map((x) => x.life))]) { const steps = lived.filter((x) => x.life === name); const of = (x) => results.find((r) => r.n === x.n && r.who === x.who); const yes = steps.filter((x) => of(x)?.ok); const line = `LIFE ${name}: ${yes.length} of ${steps.length} steps yes. NO: ${steps.filter((x) => !of(x)?.ok).map((x) => x.name).join(', ') || 'none'}`; log(line);
    fs.appendFileSync(path.join(OUT, 'life.md'), steps.map((x) => { const r = of(x); return `${r?.ok ? 'yes' : r ? 'NO ' : 'not reached'} | ${x.n} ${x.name} | ${(r?.why || []).join('; ').slice(0, 400)} | ${(r?.silent || []).length} silent | ${(r?.pics || []).join(' ')}`; }).join('\n') + '\n' + line + '\n\n'); }
  const ways = results.filter((r) => /^new-/.test(r.who) && !r.life).length; const lines = want.filter((x) => !x.way && !x.life);
  const stoodOn = (x) => results.some((r) => r.who === x.who && r.n === x.n && r.want === x.route && r.ok !== null && !gone(r) && !/^(stopped at|the walk fell over|SOMETHING WENT WRONG|EMPTY PAGE)/.test(r.why?.[0] || '') && (!x.route || (r.stands || []).includes(x.route)));
  const opened = lines.filter(stoodOn).length; const not = lines.filter((x) => !stoodOn(x)).map((x) => `${x.who} ${x.name || x.route}`);
  const wayIn = want.filter((x) => x.way).every((x) => results.some((r) => r.who === x.who && /HomeMain|CommandCenter/.test(r.name || '')));
  if (lived.length && !lines.length) { save(); process.exit(0); }
  const share = lines.length ? Math.round((1000 * opened) / lines.length) / 10 : wayIn ? 100 : 0; const red = share < 90 || !wayIn || (crawls.length > 0 && crawled < 10);
  const line = `OPENED ${opened} of ${lines.length} pages (${share} percent)${ways ? `, and ${ways} pages on the way in of new people, ${wayIn ? 'which reached Home' : 'NOT to the end'}` : ''}${crawls.length ? `, and by tapping ${crawled} pages` : ''}: ${red ? 'RED, too few' : 'enough'}${not.length ? '. Not opened: ' + not.slice(0, 40).join(', ') : ''}`;
  log(line); fs.appendFileSync(path.join(OUT, 'walk.md'), '\n\n' + line + '\n'); fs.writeFileSync(path.join(OUT, 'opened.txt'), line + '\n');
  process.exit(red ? 3 : 0);
})().catch((e) => { console.error(e); save(); process.exit(1); });
