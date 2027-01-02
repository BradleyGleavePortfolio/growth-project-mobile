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
  start: () => sim('launch', id, APP),
  stop: () => quiet(() => sim('terminate', id, APP)),
  clean: () => { ios.stop(); quiet(() => sim('uninstall', id, APP)); quiet(() => sim('keychain', id, 'reset')); if (process.env.WALK_CA) sim('keychain', id, 'add-root-cert', process.env.WALK_CA); sim('install', id, process.env.WALK_APP); for (const p of ['photos', 'camera', 'photos-add']) quiet(() => sim('privacy', id, 'grant', p, APP)); },
  picture: (f) => quiet(() => sim('io', id, 'screenshot', '--type=png', f)),
  letters: (big) => sim('ui', id, 'content_size', big ? 'extra-extra-extra-large' : 'large'),
};
const android = {
  start: () => adb('shell', 'monkey', '-p', APP, '-c', 'android.intent.category.LAUNCHER', '1'),
  stop: () => quiet(() => adb('shell', 'am', 'force-stop', APP)),
  clean: () => { quiet(() => adb('shell', 'pm', 'clear', APP)); if (process.env.WALK_MIC) quiet(() => adb('shell', 'pm', 'grant', APP, 'android.permission.RECORD_AUDIO')); }, // the phone's own question cannot be answered from inside the app
  picture: (f) => quiet(() => fs.writeFileSync(f, execFileSync('adb', ['exec-out', 'screencap', '-p'], { maxBuffer: 1 << 27, timeout: 60000 }))),
  letters: (big) => adb('shell', 'settings', 'put', 'system', 'font_scale', big ? '1.3' : '1.0'),
};
module.exports = process.env.PHONE === 'android' ? android : ios;
