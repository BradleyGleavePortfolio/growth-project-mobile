// Throwaway, never merged. What only the phone itself can do: start, stop, picture, letters. PHONE=ios or android.
'use strict';
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const APP = 'com.growthproject.app';
const run = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 27, timeout: 180000, ...o });
const sim = (...a) => run('xcrun', ['simctl', ...a]);
const adb = (...a) => run('adb', a);
const quiet = (f) => { try { return f(); } catch (e) { console.log('phone:', String(e.message).split('\n')[0]); return ''; } };
const id = process.env.WALK_DEVICE || 'booted';
const ios = {
  start: () => run('xcrun', ['simctl', 'launch', id, APP], { env: { ...process.env, SIMCTL_CHILD_TZ: 'Asia/Tashkent' } }), // where the made-up people live
  stop: () => quiet(() => sim('terminate', id, APP)),
  clean: () => { ios.stop(); quiet(() => sim('uninstall', id, APP)); quiet(() => sim('keychain', id, 'reset')); if (process.env.WALK_CA) sim('keychain', id, 'add-root-cert', process.env.WALK_CA); sim('install', id, process.env.WALK_APP); for (const p of ['photos', 'camera', 'photos-add', 'microphone']) quiet(() => sim('privacy', id, 'grant', p, APP)); },
  picture: (f) => quiet(() => sim('io', id, 'screenshot', '--type=png', f)),
  letters: (big) => sim('ui', id, 'content_size', big ? 'extra-extra-extra-large' : 'large'),
};
const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
// The page in front, as the phone itself says it. After a change of the letters the phone draws its own home page anew, and that can come over an app that was started in the same second.
const frontNow = () => /(?:topResumedActivity|mResumedActivity|ResumedActivity)[=:][^\n]*com\.growthproject\.app\//.test(quiet(() => adb('shell', 'dumpsys', 'activity', 'activities')));
let doorIs; const door = () => (doorIs ??= (quiet(() => adb('shell', 'cmd', 'package', 'resolve-activity', '--brief', '-c', 'android.intent.category.LAUNCHER', APP)).trim().split('\n').pop() || '').trim());
const android = {
  start: () => { const d = door(); for (let i = 0; i < 5; i++) { if (d.includes('/')) quiet(() => adb('shell', 'am', 'start', '-W', '-a', 'android.intent.action.MAIN', '-c', 'android.intent.category.LAUNCHER', '-n', d)); else quiet(() => adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1')); nap(1500); if (frontNow()) return; console.log('phone: the app is not in front after a start, try', i + 1); nap(2000); } },
  stop: () => quiet(() => adb('shell', 'am', 'force-stop', APP)),
  front: () => frontNow(),
  clean: () => { quiet(() => adb('shell', 'pm', 'clear', APP)); if (process.env.WALK_MIC) quiet(() => adb('shell', 'pm', 'grant', APP, 'android.permission.RECORD_AUDIO')); },
  picture: (f) => quiet(() => fs.writeFileSync(f, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 27, timeout: 60000 }))),
  letters: (big) => { adb('shell', 'settings', 'put', 'system', 'font_scale', big ? '1.3' : '1.0'); nap(8000); }, // the phone draws everything anew: wait until it is done
};
module.exports = process.env.PHONE === 'android' ? android : ios;
