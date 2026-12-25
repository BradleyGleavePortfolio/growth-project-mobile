/** Writes what a walk brought back (walk.json, missing.txt, index.html) and says why it is red, if it is. */
'use strict';
const fs = require('node:fs');
const path = require('node:path');

const once = (list) => [...new Set(list)];
const escape = (s) => String(s).replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

function report(out, { steps, videos, log, ...run }) {
  const missing = once([...log.matchAll(/\[screenshot mock\] no route for ([A-Z]+ [^\s"\\]+)/g)].map((m) => m[1]));
  // Said once at each start of the app (src/screenshots/seed.ts). A fresh phone says no, and every later start must say yes.
  const kept = [...log.matchAll(/\[stand-in\] sign-in kept: (yes|no)/g)].map((m) => m[1]);
  const signIn = kept.length > 1 && !kept.slice(1).includes('no');
  const phones = once(steps.map((s) => s.phone));
  const again = steps.filter((s) => s.stoppedOnce && s.found);
  const secondTime = again.map((s) => `${s.road}: "${s.page}" did not come up on the ${s.phone} phone at first; the second time it did`);
  const faults = [
    ...(steps.length ? [] : ['The walk took no step.']),
    ...steps.filter((s) => !s.found).map((s) => `${s.road}: "${s.page}" (${s.route}) did not come up on the ${s.phone} phone`),
    ...(signIn || !steps.length ? [] : [`The made-up sign-in did not outlive a restart of the app (${kept.join(', ') || 'the app said nothing'}).`]),
    ...once(steps.map((s) => `${s.walk}-${s.phone}.mp4`)).filter((v) => !videos.includes(v)).map((v) => `The video ${v} is missing or does not open.`),
  ];
  fs.writeFileSync(path.join(out, 'walk.json'), JSON.stringify({ ...run, faults, secondTime, signInOutlivesRestart: signIn, videos, steps }, null, 2));
  fs.writeFileSync(path.join(out, 'missing.txt'), missing.map((line) => `${line}\n`).join(''));
  const cell = (s) => (s ? `<td><a href="${escape(s.picture)}"><img src="${escape(s.picture)}" loading="lazy" width="260"></a>${
    s.found ? '' : '<br><b>not found</b>'}</td>` : '<td></td>');
  const rows = once(steps.map((s) => `${s.walk} / ${s.road} / ${s.page}`)).map((row) => `<tr><th>${escape(row)}</th>${
    phones.map((p) => cell(steps.find((s) => s.phone === p && `${s.walk} / ${s.road} / ${s.page}` === row))).join('')}</tr>`);
  fs.writeFileSync(path.join(out, 'index.html'), `<!doctype html><meta charset="utf-8"><title>iPhone simulator walk</title>
<style>body{font:15px system-ui;margin:24px}th{text-align:left;vertical-align:top}td{padding:8px;vertical-align:top}img{border:1px solid #ccc}</style>
<h1>iPhone simulator walk</h1>
<p>The people here and all they do are made up. A simulated iPhone shows nothing of the camera, notices from outside, Sign in with Apple, Apple Health, paying, speed or the live server. Not walked: signing in and up, Money, Community.</p>
<p>${escape(Object.entries(run).map(([k, v]) => `${k}: ${v}`).join(', '))}</p>
<p>${faults.length ? faults.map((f) => `<b>${escape(f)}</b>`).join('<br>') : 'Every step was found.'}</p>
<p>${again.map((s, i) => `${escape(secondTime[i])}${s.firstPicture ? ` (<a href="${escape(s.firstPicture)}">what stood there at first</a>)` : ''}`).join('<br>')}</p>
<p>${videos.map((v) => `<a href="${escape(v)}">${escape(v)}</a>`).join(' ')}</p>
<table><tr><th></th>${phones.map((p) => `<th>${escape(p)}</th>`).join('')}</tr>${rows.join('\n')}</table>
<h2>Asked for, and not in the stand-in</h2><pre>${escape(missing.join('\n') || 'Nothing.')}</pre>\n`);
  return faults;
}

module.exports = { report };
