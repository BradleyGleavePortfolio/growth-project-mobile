// Throwaway, never merged. Opens the same few pages again and again and counts how often the whole app becomes an empty page.
//   LOOP_BY=driver (the walk's own way: fresh, then go) | taps (adb input tap, as a finger); LOOP_PACE=fast | person (1 to 2 seconds between two taps); LOOP_MIN minutes
'use strict';
const fs = require('node:fs'); const path = require('node:path'); const { execFileSync } = require('node:child_process');
const adb = (...a) => { try { return execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 28, timeout: 60000 }); } catch (e) { return String(e.stdout || '') + ' !! ' + String(e.message).split('\n')[0]; } };
module.exports = async ({ cmd, wait, phone, step, signIn, restart, tipsAway, read, events, quiet, log, OUT, leaf }) => {
  const by = process.env.LOOP_BY; const person = process.env.LOOP_PACE === 'person'; const end = Date.now() + Number(process.env.LOOP_MIN || 10) * 60000;
  const pace = () => wait(person ? 1000 + Math.random() * 1000 : by === 'taps' ? 350 : 0);
  const state = { by, pace: person ? 'person' : 'fast', openings: 0, white: [], per: {}, missed: {} }; const last = []; const note = (x) => { last.push(new Date().toISOString().slice(11, 23) + ' ' + x); if (last.length > 14) last.shift(); };
  const save = () => fs.writeFileSync(path.join(OUT, 'loop.json'), JSON.stringify(state, null, 1));
  const alive = async () => (await cmd('read', {}, 8000)).is || (await cmd('read', {}, 6000)).is || null;
  /** The phone's own words about the moment, and the app once more from the beginning. */
  const white = async (at) => {
    if (await alive()) { state.slow = (state.slow || 0) + 1; log('slow, not gone, at', at); return; } // it did answer after all
    const n = state.white.length + 1; const now = new Date().toISOString().slice(11, 23);
    const all = adb('logcat', '-b', 'all', '-v', 'threadtime', '-d', '-t', '3000'); fs.writeFileSync(path.join(OUT, `white-${n}.txt`), all);
    await phone.picture(path.join(OUT, 'pics', `white-${n}.png`)); const pid = adb('shell', 'pidof', 'com.growthproject.app').trim();
    const lines = all.split('\n'); const i = lines.findIndex((l) => /handleHostException|WHITEPAGE|UIFrameGuarded/.test(l));
    state.white.push({ n, at, utc: now, opening: state.openings, pid, front: !!phone.front(), steps: [...last], said: (lines.find((l) => /handleHostException/.test(l)) || 'no handleHostException in the last 3000 lines').slice(0, 900) }); save();
    log(`WHITE PAGE ${n} at ${at}, opening ${state.openings}, process ${pid || 'gone'}`); for (const s of last) console.log('  step ' + s);
    for (const l of (i < 0 ? lines.filter((x) => /AppContext was destroyed| E |FATAL/.test(x)).slice(-25) : lines.slice(Math.max(0, i - 12), i + 90))) console.log('  log ' + l.slice(0, 420));
    await restart(); await tipsAway(); await events();
  };
  const count = (k) => { state.openings++; state.per[k] = (state.per[k] || 0) + 1; };
  if (!(await signIn(by === 'progress' ? 'client' : 'coach'))) { log('nobody could sign in'); save(); process.exit(1); }
  await tipsAway(); await events();
  const go = (...a) => ['go', ...a]; const C = { clientId: '$client', clientName: '$clientName' };
  const rows = [['Home', [['tab', 'Home']]], ['Actions', [go('CommandCenter', { tab: 'action-queue' })]], ['Clients', [go('ClientsStack', { screen: 'ClientsList', params: { view: 'needs' }, initial: false })]],
    ['Client', [go('ClientsStack', { screen: 'ClientDetail', params: C, initial: false })]], ['Client summary', [go('ClientsStack', { screen: 'ClientDetail', params: C, initial: false }), ['tap', 'Summary']]],
    ['Programs', [['tab', 'Programs']]], ['Saved workout', [go('Templates', { screen: 'CoachWorkoutBuilder', params: { planId: '$plan' }, initial: false })]]];
  const driver = async ([name, how]) => { // command for command what walk.js does for one page
    if (!(await alive())) return white('before ' + name); note('fresh'); let a = await cmd('fresh'); if (a.gone) return white(name + ', fresh'); await quiet(10000, 400); await events(); await pace(); await tipsAway();
    for (const s of how) { note(s.slice(0, 2).join(' ') + ' ' + (s[2]?.screen || s[2]?.tab || '')); a = await step(s); if (!a.ok && !a.gone) { await quiet(8000); a = await step(s); } if (a.gone) { count(name); return white(name); } if (!a.ok) { state.missed[name] = (state.missed[name] || 0) + 1; log('missed', name, a.error); } await quiet(10000, 400); await pace(); }
    count(name); await quiet(8000); await tipsAway(); await quiet(15000); const r = await alive(); if (!r) return white(name + ', after it opened');
    await events(); await phone.picture(path.join(OUT, 'now.png')); if ((await cmd('end')).gone) return white(name + ', to its end'); await quiet(5000, 400); await events(); await phone.picture(path.join(OUT, 'now.png')); note(name + ' stands');
  };
  // The places of a Pixel 6, 1080 by 2400, normal letters. What a tap did is read from the app afterwards.
  const T = { Home: [88, 2253], Programs: [270, 2253], Calendar: [631, 2253], Messages: [810, 2253], Clients: [989, 2253], needs: [593, 1810], first: [402, 769], second: [402, 948], Summary: [420, 965], back: [94, 197], bell: [822, 195], saved: [534, 543], row: [499, 1106] };
  const roads = [['Home', 'needs', 'back'], ['Home', 'Clients', 'first', 'back'], ['Home', 'bell', 'back'], ['Clients', 'first', 'Summary', 'back'], ['Home', 'Programs', 'saved', 'row', 'back'], ['Clients', 'second', 'back', 'first', 'Home'], ['Programs', 'Clients', 'Home', 'Clients', 'first', 'Home']];
  let told = 0;
  const taps = async (road) => {
    for (const k of road) { await pace(); note('tap ' + k); const [x, y] = T[k]; adb('shell', 'input', 'tap', String(x), String(y)); await pace(); const r = await alive(); count(k); if (!r) return white('tap ' + k + ' of ' + road.join(', ')); note('stands on ' + r.route.join(' > ')); if (told++ < 40) log('tap', k, '->', r.route.join(' > '), '|', r.words.slice(0, 5).join(' / ').slice(0, 120)); if (!person) await quiet(4000, 300); if (k === 'back' && (told % 10) === 0) await events(); }
  };
  // One page mounted anew, looked at for a second or two, taken away again.
  const home = async () => { note('Home anew'); const a = await cmd('fresh'); count('Home'); if (a.gone) return white('Home anew'); await quiet(10000, 400); await pace(); if (!person) await wait(200); if (!(await alive())) return white('Home stands'); await events(); };
  const progress = async () => { // left after a moment that is never the same, so also while the line of the chart still draws itself
    note('Progress'); let a = await cmd('go', { name: 'Home', params: { screen: 'Progress', initial: false } }); count('Progress'); if (a.gone) return white('Progress opens'); if (!a.ok) { state.missed.Progress = (state.missed.Progress || 0) + 1; }
    await wait(150 + Math.random() * (person ? 2000 : 900)); if (state.openings === 3) { await quiet(8000, 600); await phone.picture(path.join(OUT, 'pics', 'progress.png')); }
    note('away'); a = await cmd('fresh'); if (a.gone) return white('Progress left'); await wait(person ? 1000 + Math.random() * 1000 : 250); if (!(await alive())) return white('Progress left'); if (state.openings % 10 === 0) await events(); };
  // As a person in the morning: the app is started, the first pages are opened by real taps one to two seconds apart, and the app is closed.
  const cold = async (i) => {
    await phone.stop(); await wait(700); note('start'); await phone.start(); let r = null; for (let k = 0; k < 40 && !r?.route?.length; k++) { r = (await cmd('read', {}, 5000)).is; if (!r) await wait(300); }
    state.starts = (state.starts || 0) + 1; if (!r) return white('start ' + state.starts); if (i === 0) await tipsAway(); count('start'); await wait(1000 + Math.random() * 1500);
    for (const k of ['Clients', 'client', 'Programs', 'Home', 'bell']) { note('tap ' + k); let at = T[k];
      if (k === 'client') { const b = (await cmd('box', { what: 'Read, not answered' }, 6000)).is; if (b) at = [Math.round((b.x + b.w / 2) * 2.625), Math.round((b.y + b.h / 2) * 2.625)]; else at = T.second; }
      adb('shell', 'input', 'tap', String(at[0]), String(at[1])); await pace(); r = await alive(); count(k); if (!r) return white('tap ' + k + ' after start ' + state.starts); note('stands on ' + r.route.join(' > ')); if (i < 3) log('tap', k, at.join(','), '->', r.route.join(' > ')); }
    await events();
  };
  if (by === 'stress') { // nothing is opened: an opening is one time that the bars were taken away
    let before = 0; let now = 0; const on = () => cmd('stress', { on: true }, 8000); await on();
    while (Date.now() < end) { await wait(1500); const a = await on(); if (a.ok) { now = a.is; state.openings = before + now; continue; } if (!a.gone) { log('stress', a.error); break; } await white('bars taken away'); before = state.openings; save(); await on(); }
    await phone.picture(path.join(OUT, 'pics', 'bars.png'));
  } else
  for (let i = 0; Date.now() < end && state.white.length < Number(process.env.LOOP_STOP || 99); i++) { if (by === 'cold') await cold(i); else if (by === 'home') await home(); else if (by === 'progress') await progress(); else { const list = by === 'taps' ? roads : rows; await (by === 'taps' ? taps : driver)(list[i % list.length]); } save(); if (i % 20 === 19) log(`${state.openings} openings, ${state.white.length} white pages`); }
  const line = `LOOP ${by} ${state.pace}: ${state.white.length} white pages in ${state.openings} openings. ${JSON.stringify(state.per)}${state.starts ? ' starts ' + state.starts : ''}${Object.keys(state.missed).length ? ' missed ' + JSON.stringify(state.missed) : ''}`; log(line); fs.writeFileSync(path.join(OUT, 'opened.txt'), line + '\n'); save(); await wait(300); process.exit(0);
};
