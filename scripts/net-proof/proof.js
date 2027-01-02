// Throwaway, never merged. Breaks React Native's engine on purpose, on a drawn phone, and looks at what a person would see.
'use strict';
const fs = require('node:fs'); const path = require('node:path'); const { execFileSync, spawn } = require('node:child_process');
process.env.PHONE = 'android';
const control = require('../every-page/control'); const { cmd, wait } = control; const phone = require('../every-page/phone');
const APP = 'com.growthproject.app'; const OUT = path.resolve('proof'); fs.mkdirSync(path.join(OUT, 'pics'), { recursive: true });
const people = JSON.parse(fs.readFileSync('scripts/every-page/standin/people.json', 'utf8')); const P = people.sam;
const STATE = 'scripts/every-page/standin/state';
const adb = (...a) => { try { return execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 60000 }); } catch (e) { return String(e.stdout || '') + String(e.stderr || ''); } };
const sh = (s) => adb('shell', s).trim();
const t00 = Date.now(); const lines = []; const log = (...a) => { const s = `${new Date().toISOString().slice(11, 23)} ${a.join(' ')}`; console.log(s); lines.push(s); fs.writeFileSync(path.join(OUT, 'proof.log'), lines.join('\n') + '\n'); };
const results = []; const check = (name, ok, more = '') => { results.push({ name, ok: !!ok, more }); log(ok ? '   yes ' : '   NO  ', name, more); fs.writeFileSync(path.join(OUT, 'results.json'), JSON.stringify(results, null, 1)); };
let n = 0; const snap = async (name) => { const f = `${String(++n).padStart(3, '0')}-${name}.png`; await phone.picture(path.join(OUT, 'pics', f)); return f; };
const pid = () => sh(`pidof ${APP}`).split(' ')[0] || '';
const now = () => Number(sh('date +%s%3N'));
/** The phone's own log since a moment of the phone's clock: [{t, pid, text}] */
const logcat = (since, all = false) => adb('logcat', '-d', '-v', 'epoch', '-b', all ? 'main,system,crash' : 'main,system,crash').split('\n').map((l) => { const m = l.match(/^\s*(\d+\.\d+)\s+(\d+)\s+(\d+)\s+(\w)\s+(.*)$/); return m && { t: Math.round(Number(m[1]) * 1000), pid: m[2], level: m[4], text: m[5] }; }).filter((x) => x && x.t >= since - 5);
const read = async (ms = 6000) => (await cmd('read', {}, ms)).is;
const quiet = (max = 15000) => cmd('quiet', { max, still: 700 }, max + 15000);
const leaf = (r) => r?.route?.at(-1) ?? '(none)';
async function awake(ms = 90000, not = '') { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (not) { const p = pid(); if (!p || p === not) { await wait(100); continue; } } const r = await read(4000); if (r?.route?.length) return { r, at: now() }; await wait(150); } return { r: null, at: now() }; }
const must = async (what, a, ms) => { let r; for (let i = 0; i < 12; i++) { r = await cmd(what, a, ms); if (r.ok) return r; await wait(900); } throw new Error(`${what} ${JSON.stringify(a)}: ${r.error}`); };
async function tipsAway() { for (let i = 0; i < 4; i++) { const r = await read(); const b = (r?.buttons || []).map((x) => x.label || x.text); const w = ['Skip tips', 'Skip'].find((x) => b.includes(x)); if (!w) return; await cmd('tap', { what: w }); await quiet(6000); } }
async function signIn(email) {
  phone.clean(); await wait(1000); phone.start(); await wait(2500); await quiet(20000); await cmd('tap', { what: 'Log in' }); await wait(900);
  await must('type', { what: 'Email', text: email }); await must('type', { what: 'Password', text: people.password }); await wait(500); await must('tap', { what: 'Sign in' });
  for (let i = 0; i < 90; i++) { const r = await read(); if (r && !/^(Login|Welcome)$/.test(leaf(r)) && r.route.length > 1) break; await wait(1000); }
  await quiet(30000); await tipsAway(); const r = await read(); log('signed in:', r?.route?.join(' > ')); return r;
}
const fault = (where) => { const t = now(); log(`FAULT on the ${where} thread`, sh(`am broadcast -n ${APP}/com.growthproject.faultswitch.FaultSwitch --es where ${where}`).split('\n').pop()); return t; };
/** The phone's glass as a film, eight pictures a second, from before the fault on. */
function film(name, seconds) { adb('shell', 'rm', '-f', '/sdcard/f.mp4'); const from = now(); const p = spawn('adb', ['shell', 'screenrecord', '--time-limit', String(seconds), '--bit-rate', '6000000', '/sdcard/f.mp4'], { stdio: 'ignore' }); return { from, end: () => new Promise((ok) => { const done = () => { try { const f = path.join(OUT, name + '.mp4'); adb('pull', '/sdcard/f.mp4', f); execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', f, '-vf', 'fps=2,scale=270:-1,drawtext=text=\'%{pts\\:hms}\':fontsize=22:x=8:y=8:box=1:boxcolor=white:fontcolor=black,tile=8x3', '-frames:v', '1', path.join(OUT, 'pics', `film-${name}.png`)], { timeout: 120000 }); } catch (e) { log('film', String(e.message).slice(0, 300)); } ok(); }; if (p.exitCode !== null) done(); else p.on('exit', done); }) }; }
const inFront = () => (sh('dumpsys activity activities').match(/topResumedActivity=[^\n]*/) || [''])[0];
const told = (since, words) => logcat(since).filter((x) => words.test(x.text));
const age = (since) => now() - since;
let lastOwnFault = -1e9; // the phone's clock
async function settledAt(ms = 11500) { await wait(ms); } // past the ten seconds of expo-updates after the first page

/** One fault with the page in front, and the app expected back by itself. */
async function comesBack(name, where, pages) {
  const rest = 61500 - age(lastOwnFault); if (rest > 0) { log('waiting', Math.round(rest / 1000), 's, so that this is a first fault again'); await wait(rest); }
  if (pages) for (const [w, a] of pages) { await cmd(w, a); await wait(600); } await quiet(); await tipsAway();
  const before = await read(); const p0 = pid(); await snap(`${name}-1-before`); const f = film(name, 12); await wait(1500);
  let t; if (where === 'jsfatal') { t = now(); log('FAULT: an error nothing catches, in the pages'); void cmd('fatal', {}, 1500); await wait(700); } else t = fault(where); lastOwnFault = t;
  const back = await awake(60000, p0); await quiet(20000); await f.end(); const p1 = pid(); await snap(`${name}-3-after`);
  const l = logcat(t); const at = (re) => l.find((x) => re.test(x.text)); const caught = at(/EngineRestart.*ended after a fault/); const shown = at(/Displayed com\.growthproject\.app\/\.MainActivity/); const proc = at(/Start proc .*com\.growthproject\.app/);
  const ms = (x) => (x && caught ? `${x.t - caught.t} ms` : 'not seen');
  log(`${name}: before ${before?.route?.join(' > ')} (process ${p0}); after ${back.r?.route?.join(' > ')} (process ${p1}); from the fault: new process ${ms(proc)}, page drawn ${ms(shown)} (${shown?.text.split(':').pop().trim() ?? ''}), first own page answers ${back.r && caught ? back.at - caught.t : '?'} ms`);
  check(`${name}: the fault was caught and the app came back by itself`, caught && back.r && p1 && p1 !== p0);
  check(`${name}: on its normal first page, still signed in`, back.r && /CommandCenter|HomeMain/.test(back.r.route.join()) && !/Login|Welcome/.test(back.r.route.join()), leaf(back.r));
  check(`${name}: no crash window, no crash in the phone's log`, !at(/FATAL EXCEPTION/));
  fs.writeFileSync(path.join(OUT, `${name}.logcat.txt`), l.filter((x) => /EngineRestart|FaultSwitch|AppContext|ActivityTaskManager|ActivityManager.*growthproject|Zygote.*signal|AndroidRuntime|ReactHost|ErrorRecovery|dev\.expo\.updates|made-up|^\s+at |Caused by/.test(x.text)).map((x) => `${(x.t / 1000).toFixed(3)} ${x.pid} ${x.level} ${x.text}`).slice(0, 260).join('\n'));
  await tipsAway(); return { back, t, shown, caught };
}
const reports = () => { try { return fs.readFileSync(path.join(STATE, 'faults.log'), 'utf8'); } catch { return ''; } };
const calls = (re) => { try { return fs.readFileSync(path.join(STATE, 'api.log'), 'utf8').split('\n').filter((l) => re.test(l)); } catch { return []; } };
const FILE = ['go', { name: 'ClientsStack', params: { screen: 'ClientDetail', params: { clientId: P.threeWeeks.id, clientName: 'Margaret Ellison' }, initial: false } }];
const coldStart = async (name, filmed) => { phone.stop(); await wait(1500); const f = filmed && film(filmed, 12); if (f) await wait(1500); const t = now(); sh(`am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${APP}/.MainActivity`); const b = await awake(); if (f) { await quiet(20000); await f.end(); } const l = logcat(t); const s = l.find((x) => /Displayed com\.growthproject\.app\/\.MainActivity/.test(x.text)); log(`${name}: an ordinary start: page drawn ${s ? s.t - t : '?'} ms, first own page answers ${b.at - t} ms, ${b.r?.route?.join(' > ')}`); check(`${name}: an ordinary close and open is signed in, nothing restarted`, b.r && !/Login|Welcome/.test(b.r.route.join()) && !l.some((x) => /EngineRestart/.test(x.text))); return b; };
const homeAndBack = async (name) => { await quiet(); const r0 = await read(); const p0 = pid(); const t = now(); adb('shell', 'input', 'keyevent', 'HOME'); await wait(4000); sh(`am start -a android.intent.action.MAIN -c android.intent.category.LAUNCHER -n ${APP}/.MainActivity`); await wait(2500); const r1 = await read(10000); check(`${name}: to the phone's home page and back: the same process on the same page`, p0 && pid() === p0 && leaf(r0) === leaf(r1) && !logcat(t).some((x) => /EngineRestart/.test(x.text)), leaf(r1)); };
/** How often a text stands in the tables of messages. */
const where = (words) => execFileSync('bash', ['-c', `cd scripts/every-page/standin && . ./env.sh >/dev/null 2>&1; B=$(bash pg.sh bin); for t in $("$B/psql" "$DIRECT_URL" -Atc "select format('%I.%I:%I', table_schema, table_name, column_name) from information_schema.columns where table_schema='public' and column_name in ('body','content','text') and table_name ~* 'message'"); do n=$("$B/psql" "$DIRECT_URL" -Atc "select count(*) from \${t%%:*} where \${t##*:}::text = '${words}'"); [ "$n" = 0 ] || echo "$t $n"; done`], { encoding: 'utf8', env: { ...process.env, RP_W: path.resolve('be') } }).trim();
const PART = {
  async today() { // the fault switch in phone main as it is
    await signIn(P.coach.email); await settledAt(); await cmd(...FILE); await wait(600); await quiet(); const p0 = pid(); await snap('today-1-before'); const f = film('today', 12); await wait(1500); const t = fault('ui'); await wait(4000); await snap('today-2-four-seconds-later'); await f.end(); await wait(15000); await snap('today-3-twenty-seconds-later');
    const r = await cmd('read', {}, 8000); const l = logcat(t);
    check('today: the white page is made again: the process lives, nothing answers, no crash is told', pid() === p0 && r.gone && !l.some((x) => /FATAL EXCEPTION/.test(x.text)), `process ${p0}`);
    check('today: the phone says what the walk saw: AppContext was destroyed', l.some((x) => /AppContext was destroyed/.test(x.text)));
    const n0 = reports().length; await wait(8000); check('today: no report reached Sentry', !/made-up fault on the ui thread/.test(reports()), `${n0} bytes of reports in all`);
    await coldStart('today');
  },
  async coach() {
    await signIn(P.coach.email); await settledAt(); await homeAndBack('with the net'); await coldStart('with the net', 'ordinary'); await settledAt();
    const one = await comesBack('ui', 'ui', [FILE]);
    // a second fault within a minute, after the ten seconds of expo-updates
    await wait(Math.max(0, 11500 - (now() - one.back.at))); const p0 = pid(); const t = now(); log('seconds since the first fault:', Math.round((t - one.caught.t) / 1000)); const f = film('second', 12); await wait(1200); lastOwnFault = fault('ui'); await f.end(); await wait(3000); await snap('second-after');
    let l = logcat(t); check('second fault within a minute: a crash as Android knows it, and no start by itself', l.some((x) => /FATAL EXCEPTION/.test(x.text)) && !pid() && !/growthproject/.test(inFront()), `process before ${p0}, after ${pid() || 'none'}; in front: ${inFront().slice(0, 120)}`);
    fs.writeFileSync(path.join(OUT, 'second.logcat.txt'), l.filter((x) => /EngineRestart|FaultSwitch|ActivityTaskManager|ActivityManager.*growthproject|AndroidRuntime/.test(x.text)).map((x) => `${(x.t / 1000).toFixed(3)} ${x.pid} ${x.level} ${x.text}`).slice(0, 120).join('\n'));
    await wait(1000); await coldStart('opened by hand after that crash');
    // within ten seconds of the first page: expo-updates' own way
    { const t2 = now(); await wait(1500); fault('ui'); await wait(13000); l = logcat(t2); const up = l.find((x) => /could not recover from error, crashing/.test(x.text)); const own = l.find((x) => /EngineRestart/.test(x.text)); check("within ten seconds of the first page expo-updates answers, and this does not get in its way", up && !own && l.some((x) => /FATAL EXCEPTION/.test(x.text)) && !pid(), up?.text.slice(0, 160)); }
    await coldStart('opened by hand after that'); await settledAt();
    await comesBack('js', 'js', [FILE]); await settledAt(); await comesBack('native', 'native', [FILE]); await settledAt(); await comesBack('jsfatal', 'jsfatal', [FILE]); await settledAt();
    // behind another app: nothing comes to the front
    { const rest = 61500 - age(lastOwnFault); if (rest > 0) await wait(rest); adb('shell', 'input', 'keyevent', 'HOME'); await wait(4000); const t3 = now(); const p3 = pid(); fault('ui'); lastOwnFault = t3; await wait(9000); const front = inFront(); await snap('behind-after'); l = logcat(t3); check('a fault behind another app: the process ends, nothing comes to the front', p3 && l.some((x) => /EngineRestart.*ended after a fault/.test(x.text)) && !/growthproject/.test(front) && pid() !== p3 && !l.some((x) => /FATAL EXCEPTION/.test(x.text)), front.slice(0, 120)); await coldStart('opened by hand after that, too'); await settledAt(); }
    { const rest = 61500 - age(lastOwnFault); if (rest > 0) await wait(rest); const body = `From the coach in the moment of the fault ${Date.now()}`; await cmd('go', { name: 'ClientsStack', params: { screen: 'ClientMessages', params: { clientId: P.threeWeeks.id, clientName: 'Margaret Ellison' }, initial: false } }); await wait(1500); await quiet(); let r = await read(); const b = r?.inputs?.at(-1); log('coach chat:', r?.route?.join(' > '), JSON.stringify(b)); await cmd('type', { what: b?.id || b?.label || b?.hint, text: body }); await wait(800); r = await read(); const send = (r?.buttons || []).find((x) => /^send/i.test(x.label || x.text || x.id)); const p0 = pid(); const heldBefore = calls(/HELD/).length; fs.writeFileSync(path.join(STATE, 'hold'), ''); const tapped = cmd('tap', { what: send?.id || send?.label || 'Send' }, 4000); for (let i = 0; i < 60 && calls(/HELD/).length === heldBefore; i++) await wait(100); const held = calls(/HELD/).length - heldBefore; fault('ui'); lastOwnFault = now(); await wait(300); fs.unlinkSync(path.join(STATE, 'hold')); await tapped; const back = await awake(60000, p0); await quiet(); await wait(6000); const n1 = where(body); await cmd('go', { name: 'ClientsStack', params: { screen: 'ClientMessages', params: { clientId: P.threeWeeks.id, clientName: 'Margaret Ellison' }, initial: false } }); await wait(1500); await quiet(); await wait(1500); r = await read(); await snap('coach-sent-once'); const n2 = where(body); log('coach chat after:', (r?.words || []).filter((w) => w.includes('moment of the fault')).join(' || '), '| calls', calls(/ POST \S*messages(\?| |$)/).slice(-4).join(' || ')); check('a message of the coach, taken by the server and never answered: the start does not send it again', held === 1 && back.r && / 1$/.test(n1) && n1 === n2, n2); fs.appendFileSync(path.join(STATE, 'api.log'), ''); await settledAt(); }
    await wait(6000); const rep = reports(); fs.writeFileSync(path.join(OUT, 'reports.txt'), rep.slice(-400000));
    const ev = rep.split('\n').filter((x) => x.includes('made-up fault')); const mine = ev.filter((x) => x.includes('engine_restart'));
    for (const where of ['ui', 'js', 'native']) check(`the fault on the ${where} thread reached Sentry with its stack`, mine.some((x) => x.includes(`made-up fault on the ${where} thread`) && /FaultSwitch/.test(x) && /"frames"/.test(x)));
    check('the crash of the second fault reached Sentry as a crash', ev.some((x) => !x.includes('engine_restart') && /"handled":\s*false/.test(x)));
    check('no name, no email, no page text in these reports', ev.length && !ev.some((x) => /rig\.test|Margaret|Ellison|Sam Carter|"ip_address":"\d/.test(x)), `${ev.length} reports`);
    fs.writeFileSync(path.join(OUT, 'one-report.json'), (mine[0] || '').slice(0, 60000));
  },
  async client() {
    await signIn(P.threeWeeks.email); await settledAt();
    const V = { ...(people.vars || {}), ...(P.vars || {}) };
    await cmd('go', { name: 'WorkoutTab', params: { screen: 'WorkoutAssignmentDetail', params: { assignmentId: V.$assignment }, initial: false } }); await wait(1500); await quiet(); await cmd('tap', { what: 'Start' }); await wait(2500); await quiet();
    let r = await read(); log('workout:', r?.route?.join(' > '), JSON.stringify((r?.ids || []).filter((x) => /^set-/.test(x)).slice(0, 12)), '|', (r?.words || []).slice(0, 30).join(' / ').slice(0, 500));
    const fields = r?.inputs || []; log('workout fields:', JSON.stringify(fields)); if (fields.length >= 2) { for (const [k, text] of [[0, '40'], [1, '11']]) await cmd('type', { what: fields[k].id || fields[k].label || fields[k].hint, text }); await wait(300); }
    log('done:', JSON.stringify(await cmd('tap', { what: 'Done' }))); await wait(1500); await quiet(); r = await read(); const withSet = (r?.words || []).join(' / '); log('workout with one set done:', withSet.slice(0, 500)); await snap('workout-set-done'); check('workout: one set is done before the fault', /Set 2 of 3/.test(withSet));
    // a message half typed stays in the box of its chat; the workout stays open behind it
    await cmd('go', { name: 'Home', params: { screen: 'Messages', initial: false } }); await wait(1500); await quiet(); r = await read(); log('chat fields:', JSON.stringify(r?.inputs)); const box = r?.inputs?.at(-1); const half = 'Hey, loved the lower body day, my kn';
    await cmd('type', { what: box?.id || box?.label || box?.hint, text: half }); await wait(1500);
    await comesBack('workout', 'ui');
    r = await read(); const words = r?.words?.join(' | ') || ''; log('home after:', words.slice(0, 900)); await snap('workout-4-home');
    await cmd('go', { name: 'Home', params: { screen: 'Messages', initial: false } }); await wait(1500); await quiet(); r = await read(); await snap('chat-after'); check('the half typed message stands in its box again', r?.words?.some((w) => w.includes(half)));
    await cmd('go', { name: 'WorkoutTab', params: { screen: 'WorkoutAssignmentDetail', params: { assignmentId: V.$assignment }, initial: false } }); await wait(1500); await quiet(); r = await read(); const resume = (r?.buttons || []).map((b) => b.label || b.text).find((x) => /resume|continue|go on|back to/i.test(x)); log('workout page buttons:', (r?.buttons || []).map((b) => b.label || b.text).join(' / ').slice(0, 600)); await cmd('tap', { what: resume || 'Start' }); await wait(2500); await quiet(); r = await read(); await snap('workout-after'); log('workout after:', (r?.words || []).slice(0, 40).join(' / ').slice(0, 700)); check('the running workout is there again with its set done', /ActiveWorkout/.test(leaf(r)) && /Set 2 of 3/.test((r?.words || []).join(' / ')), resume || 'by Start');
    // Send, and the fault in the same moment: the message is there once
    await settledAt(); { const rest = 61500 - age(lastOwnFault); if (rest > 0) await wait(rest); }
    const write = async (words) => { await cmd('go', { name: 'Home', params: { screen: 'Messages', initial: false } }); await wait(1500); await quiet(); r = await read(); const b2 = r?.inputs?.at(-1); await cmd('type', { what: b2?.id || b2?.label || b2?.hint, text: words }); await wait(800); r = await read(); return (r?.buttons || []).find((b) => /^send/i.test(b.label || b.text || b.id)); };
    const plain = `Sent with nothing wrong ${Date.now()}`; let send = await write(plain); log('send button:', JSON.stringify(send)); await cmd('tap', { what: send?.id || send?.label || 'Send' }); await quiet(); await wait(2000);
    const body = `Sent in the moment of the fault ${Date.now()}`; send = await write(body); const t = now(); const p0 = pid(); const heldBefore = calls(/HELD/).length; fs.writeFileSync(path.join(STATE, 'hold'), ''); const tapped = cmd('tap', { what: send?.id || send?.label || 'Send' }, 4000); for (let i = 0; i < 60 && calls(/HELD/).length === heldBefore; i++) await wait(100); const held = calls(/HELD/).length - heldBefore; fault('ui'); lastOwnFault = t; await wait(300); fs.unlinkSync(path.join(STATE, 'hold')); await tapped;
    const back = await awake(60000, p0); await quiet(); await wait(6000); const posts = calls(/ POST \S*\/messages(\?| |$)/).slice(-6); log('calls:', posts.join(' || '));
    const one = where(plain); const two = where(body); log('in the database, the ordinary one:', one.replace(/\n/g, ', '), '; the one of the fault:', two.replace(/\n/g, ', '));
    await cmd('go', { name: 'Home', params: { screen: 'Messages', initial: false } }); await wait(1500); await quiet(); await wait(1500); r = await read(); await snap('sent-once'); const shown = (r?.words || []).filter((w) => w.includes(body)).length; check('a message the server had taken and whose answer never came (the fault came first) is there once: in the database as often as an ordinary one, and once in the chat', held === 1 && back.r && one && one === two && / 1$/.test(two) && shown === 1, `${two}; in the chat ${shown}; calls ${posts.length}`);
  },
  async store() { // the file as the store gets it: the switch is not in it
    await signIn(P.coach.email); await settledAt(); const t = now(); const p0 = pid(); const say = sh(`am broadcast -n ${APP}/com.growthproject.faultswitch.FaultSwitch --es where ui`); await wait(5000); const r = await read(); check('the store file knows no fault switch: nothing happens', pid() === p0 && r?.route?.length && !logcat(t).some((x) => /FaultSwitch: throws|EngineRestart/.test(x.text)), say.split('\n').pop()); check('no such receiver is in the store file', !/faultswitch/i.test(sh(`dumpsys package ${APP}`))); await homeAndBack('store file'); await coldStart('store file'); await quiet(); await wait(2500); await snap('store-home');
  },
};
(async () => {
  for (const part of process.argv.slice(2)) { const [name, file] = part.split(':'); log(`== ${name}, ${file}`); try { phone.stop(); log(adb('install', '-r', file).trim().split('\n').pop()); await PART[name](); } catch (e) { check(`${name}: the proof itself went to its end`, false, e.message); await snap(`${name}-fell-over`); const r = await read(); log('stands:', r?.route?.join(' > '), (r?.words || []).slice(0, 30).join(' / ')); } }
  const no = results.filter((r) => !r.ok); log(`${results.length} looked at, ${results.length - no.length} yes, ${no.length} no, ${Math.round((Date.now() - t00) / 60000)} minutes`); no.forEach((r) => log('NO', r.name, r.more)); process.exit(no.length ? 3 : 0);
})();
