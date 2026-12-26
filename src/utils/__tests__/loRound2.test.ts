/** Seat LO, round 2: attacks of its own on the box of a typed date. Never merged. */
import * as fs from 'fs';
import { typeDate as head, typedDateToIso } from '../date';

jest.setTimeout(900_000);
type Answer = (next: string, prev: string) => string;
const say = (line: string) => fs.writeSync(1, `LO2| ${line}\n`);

/** The box at b5cd2baa, plain, with the fix LO wrote down, and with the one LS wrote down. */
const old = (fix: '' | 'LO' | 'LS'): Answer => (next, prev) => {
  if (prev === `${next}/`) return next.slice(0, -1);
  if (next.length < prev.length) {
    let same = 0;
    while (same < next.length && next[same] === prev[same]) same += 1;
    if (prev.endsWith(next.slice(same))) return next;
  }
  if (fix === 'LO') {
    const was = prev.split('/');
    const now = next.split('/');
    if (was.length === 3 && /^\d{0,2}\/\d{0,2}\/\d{0,4}$/.test(next) && was.filter((p, i) => p !== now[i]).length === 1) return next;
  }
  if (fix === 'LS' && next.length === prev.length + 1) {
    let s = 0;
    while (s < prev.length && next[s] === prev[s]) s += 1;
    if (next.slice(s + 1) === prev.slice(s) && prev[s] === '/') return next;
  }
  const parts = next.split(/[/.-]+/).map((part) => part.replace(/\D/g, ''));
  let box = '';
  for (let i = 0; i < 2; i += 1) {
    let part = parts[i] ?? '';
    if (part.length > 2) {
      parts[i + 1] = part.slice(2) + (parts[i + 1] ?? '');
      part = part.slice(0, 2);
    }
    if (part.length === 1 && parts.length > i + 1) part = `0${part}`;
    if (part.length < 2) return box + part;
    box += `${part}/`;
  }
  return box + (parts[2] ?? '').slice(0, 4);
};

/** What a person reads in the box, by a calendar of its own. */
function reads(text: string): string | null {
  const [, m, d, y] = /^\s*(\d{1,2})\/(\d{1,2})\/(\d{4})\s*$/.exec(text) ?? [];
  if (!y) return null;
  const leap = (+y % 4 === 0 && +y % 100 !== 0) || +y % 400 === 0;
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (+m < 1 || +m > 12 || +d < 1 || +d > days[+m - 1]) return null;
  return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
}

type Step = { at?: (box: string) => [number, number]; put: string };
/** A phone whose page answers `lag` events late: an answer that is older than the last key is thrown away (react-native, eventCount). */
function run(start: string, steps: Step[], answer: Answer, lag = 0, cursor: 'kept' | 'end' = 'kept') {
  let phone = start;
  let page = start;
  let from = start.length;
  let to = from;
  const waiting: string[] = [];
  const answerOne = () => {
    const text = waiting.shift() as string;
    page = answer(text, page);
    if (waiting.length === 0 && page !== phone) {
      const behind = phone.length - to;
      phone = page;
      from = to = cursor === 'kept' ? Math.max(phone.length - behind, 0) : phone.length;
    }
  };
  for (const { at, put } of steps) {
    if (at) {
      while (waiting.length) answerOne(); // a tap is slower than the page
      [from, to] = at(phone).map((n) => Math.min(Math.max(n, 0), phone.length));
    }
    if (put === '<' && from === to) from = Math.max(from - 1, 0);
    const letters = put === '<' ? '' : put.slice(0, Math.max(10 - phone.length + to - from, 0));
    if (put !== '<' && !letters) continue;
    if (put === '<' && from === to) continue;
    phone = phone.slice(0, from) + letters + phone.slice(to);
    from = to = from + letters.length;
    waiting.push(phone);
    while (waiting.length > lag) answerOne();
  }
  while (waiting.length) answerOne();
  return { phone, page };
}
const plain: Answer = (next) => next;

/** Where part `p` (0 month, 1 day, 2 year) stands in the box; with a slash gone, where a person would still tap. */
const span = (box: string, p: number): [number, number] => {
  const parts = box.split('/');
  let a = 0;
  for (let i = 0; i < p; i += 1) a += (parts[i] ?? '').length + 1;
  return [a, a + (parts[p] ?? '').length];
};
const keys = (text: string): Step[] => [...text].map((put) => ({ put }));
const first = (at: Step['at'], steps: Step[]): Step[] => [{ ...steps[0], at }, ...steps.slice(1)];

function ways(p: number, v: string, rest: string): [string, Step[]][] {
  const list: [string, Step[]][] = [
    ['marked, typed over', first((b) => span(b, p), keys(v))],
    ['marked, deleted, typed', first((b) => span(b, p), keys(`<${v}`))],
    ['marked, pasted', [{ at: (b) => span(b, p), put: v }]],
    ['marked, pasted with a space before', [{ at: (b) => span(b, p), put: ` ${v}` }]],
    ['marked, pasted with a space behind', [{ at: (b) => span(b, p), put: `${v} ` }]],
    ['marked, pasted with a line end', [{ at: (b) => span(b, p), put: `${v}\n` }]],
    ['marked with the slash behind, digits', first((b) => [span(b, p)[0], span(b, p)[1] + 1], keys(v))],
    ['marked with the slash behind, digits and a slash', first((b) => [span(b, p)[0], span(b, p)[1] + 1], keys(`${v}/`))],
    ['marked with the slash before, a slash and digits', first((b) => [span(b, p)[0] - 1, span(b, p)[1]], keys(`/${v}`))],
    ['typed before it, then the old taken away', [...first((b) => [span(b, p)[0], span(b, p)[0]], keys(v)), ...first((b) => [span(b, p)[1], span(b, p)[1]], keys('<<'))]],
    ['marked to the end, digits only', first((b) => [span(b, p)[0], b.length], keys(v + rest.replace(/\D/g, '')))],
    ['marked to the end, with slashes', first((b) => [span(b, p)[0], b.length], keys(v + (rest ? `/${rest}` : '')))],
    ['marked to the end, pasted', [{ at: (b) => [span(b, p)[0], b.length], put: v + (rest ? `/${rest}` : '') }]],
  ];
  for (let off = 0; off <= (p === 2 ? 4 : 2); off += 1)
    for (let n = 1; n <= 4; n += 1) {
      const at = (b: string): [number, number] => [span(b, p)[0] + off, span(b, p)[0] + off];
      list.push([`tapped at ${off}, ${n} away, typed`, first(at, keys('<'.repeat(n) + v))]);
      list.push([`tapped at ${off}, ${n} away, a slash and typed`, first(at, keys(`${'<'.repeat(n)}/${v}`))]);
      list.push([`tapped at ${off}, typed, ${n} away`, first(at, keys(v + '<'.repeat(n)))]);
    }
  return list;
}

const STARTS = ['10/05/2026', '01/04/2027', '12/28/2026', '11/09/2026', '02/29/2028', '03/01/2027', '10/5/2026', '7/4/2027', '1/11/2027'];
const VALUES = [
  ['01', '1', '02', '2', '07', '7', '10', '11', '12'],
  ['01', '1', '02', '05', '5', '09', '9', '10', '11', '12', '15', '20', '22', '26', '29', '30', '31'],
  ['2026', '2027', '2028', '2030'],
];

function count(answer: Answer, lag: number, cursor: 'kept' | 'end', only = '') {
  const wrong: string[] = [];
  const lost: string[] = [];
  const split: string[] = [];
  let n = 0;
  let held = 0;
  for (const start of STARTS) for (const p of [0, 1, 2]) for (const v of VALUES[p]) {
    const parts = start.split('/');
    const meant = reads(parts.map((x, i) => (i === p ? v : x)).join('/'));
    for (const [name, steps] of ways(p, v, parts.slice(p + 1).join('/'))) {
      if (only && !name.startsWith(only)) continue;
      n += 1;
      const there = run(start, steps, plain).phone;
      const { phone, page } = run(start, steps, answer, lag, cursor);
      const sent = typedDateToIso(page);
      if (phone !== page || sent !== reads(page)) split.push(`${start} ${name} ${v}: phone ${phone}, page ${page}, sent ${sent}`);
      if (sent && sent !== meant && sent !== reads(there)) wrong.push(`${start}, part ${p}, ${name}, ${v}: ${page}, a plain box has ${there}`);
      if (reads(there)) held += 1;
      if (reads(there) && !sent) lost.push(`${start}, part ${p}, ${name}, ${v}: ${JSON.stringify(page)}, a plain box has ${there}`);
    }
  }
  return { n, held, wrong, lost, split };
}

it('A: a part changed in every way: the day that is sent is the day in the box, and never another', () => {
  const zero: number[] = [];
  for (const lag of [0, 1, 2, 3]) for (const cursor of ['kept', 'end'] as const) {
    const r = count(head, lag, cursor);
    say(`A head, answers ${lag} late, cursor ${cursor}: ${r.n} ways, plain box holds a date ${r.held}, another date ${r.wrong.length}, lost ${r.lost.length}, box and page differ ${r.split.length}`);
    [...r.wrong.slice(0, 12), ...r.lost.slice(0, 6), ...r.split.slice(0, 6)].forEach((x) => say(`   ${x}`));
    if (lag === 0) zero.push(r.wrong.length, r.lost.length, r.split.length);
  }
  expect(zero).toEqual([0, 0, 0, 0, 0, 0]);
});

it('B: the two fixes of round 1 on the same ways', () => {
  for (const fix of ['', 'LO', 'LS'] as const) {
    const r = count(old(fix), 0, 'kept');
    say(`B b5cd2baa${fix ? ` with the fix of ${fix}` : ''}: ${r.n} ways, another date ${r.wrong.length}, lost ${r.lost.length}`);
    r.wrong.slice(0, 5).forEach((x) => say(`   ${x}`));
  }
});

it('B2: the set of the builder, counted again for all four', () => {
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => String(i + 1));
  const both = (l: string[]) => [...l.map((n) => n.padStart(2, '0')), ...l.filter((n) => n.length < 2)];
  const parts = [[0, 2, both(upTo(12))], [3, 5, both(upTo(31))], [6, 10, ['1999', '2025', '2026', '2027', '2028', '2030']]] as const;
  for (const [name, answer] of [['head', head], ['b5cd2baa', old('')], ['LO', old('LO')], ['LS', old('LS')]] as [string, Answer][]) {
    let n = 0;
    let wrong = 0;
    for (const date of ['10/05/2026', '01/11/2026', '11/11/2026', '10/10/2026', '12/31/2026', '02/28/2027', '03/01/2026']) parts.forEach(([a, b, news], part) => news.forEach((v) => {
      const meant = reads(date.split('/').map((o, i) => (i === part ? v : o)).join('/'));
      const list: [number, number, string][] = [[a, b, v], [a, b, `<${v}`]];
      for (let at: number = a; at <= b; at += 1) list.push([at, at, `<${v}`], [at, at, `<<${v}`]);
      for (const [x, y, k] of list) {
        n += 1;
        const there = reads(run(date, first(() => [x, y], keys(k)), plain).phone);
        const sent = typedDateToIso(run(date, first(() => [x, y], keys(k)), answer).page);
        if (sent && sent !== meant && sent !== there) wrong += 1;
      }
    }));
    say(`B2 ${name}: ${n} ways, another date ${wrong}`);
    if (name === 'head') expect(wrong).toBe(0);
  }
});

/** One step: what a person would read in the keyboard's own text, whole; signs or none between the parts, a time behind it left out. */
const human = (next: string) => {
  const [, m, d, y] = /^\s*(\d\d?)[/.-](\d\d?)[/.-](\d{4})(?!\d)/.exec(next) ?? /^\s*(\d\d)(\d\d)(\d{4})(?!\d)/.exec(next) ?? [];
  return y ? reads(`${m}/${d}/${y}`) : null;
};
function judge(prev: string, next: string, bad: Map<string, string[]>) {
  const out = head(next, prev);
  const sent = typedDateToIso(out);
  const put = (k: string) => { const l = bad.get(k) ?? []; l.push(`${JSON.stringify(prev)} -> ${JSON.stringify(next)} -> ${JSON.stringify(out)}`); bad.set(k, l); };
  if (sent !== reads(out)) put('sent is not what the box reads');
  if (reads(next) && sent !== reads(next)) put('a whole date in the keyboard text is read otherwise');
  if (sent && sent !== human(next)) put('a date out of a text that was none');
  if (sent && out.replace(/\D/g, '') !== next.replace(/\D/g, '') && !human(next)) put('digits changed');
  return out;
}

it('C: every key at every place, and every key after it (two deep), from five boxes', () => {
  const bad = new Map<string, string[]>();
  let n = 0;
  const KEYS = [...'0123456789/.<- '];
  const edits = (box: string) => {
    const list: string[] = [];
    for (let a = 0; a <= box.length; a += 1) for (let b = a; b <= box.length; b += 1) for (const k of KEYS) {
      if (k === '<') { if (a === b && a === 0) continue; list.push(box.slice(0, a === b ? a - 1 : a) + box.slice(b)); }
      else if (box.length - (b - a) < 10) list.push(box.slice(0, a) + k + box.slice(b));
    }
    return [...new Set(list)];
  };
  for (const start of ['10/05/2026', '1/11/2027', '10/5/2026', '11/11/2', '01/']) for (const one of edits(start)) {
    n += 1;
    const box = judge(start, one, bad);
    for (const two of edits(box)) { n += 1; judge(box, two, bad); }
  }
  say(`C two deep: ${n} steps`);
  bad.forEach((l, k) => { say(`   ${k}: ${l.length}`); l.slice(0, 14).forEach((x) => say(`      ${x}`)); });
  expect([...bad.keys()].filter((k) => k !== 'a date out of a text that was none' && k !== 'digits changed')).toEqual([]);
});

it('D: a million random keys, marks, pastes and quick deletes, the page up to three answers late', () => {
  let seed = 20261226;
  const rnd = (n: number) => { seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff; return (seed >>> 8) % n; };
  const PASTES = ['15', '7', '7/4/2027', '07/04/2027', '10/15/2026\n', '12-25-2026', '07042027', ' 7/4/2027 ', '5/1/26', '2026-10-05', '4/2027', '11/', '/15/', '10/15', '152026', 'Oct 5', '9:00 AM', '1.2.2027', '\u200e7/4/2027'];
  const bad = new Map<string, string[]>();
  const split: string[] = [];
  let n = 0;
  for (let s = 0; s < 60_000; s += 1) {
    const steps: Step[] = [];
    for (let i = 0; i < 16; i += 1) {
      const r = rnd(20);
      const put = r < 11 ? String(rnd(10)) : r < 16 ? '<' : r < 18 ? '/' : PASTES[rnd(PASTES.length)];
      if (rnd(3) === 0) { const a = rnd(11); const b = rnd(3) ? a : a + rnd(6); steps.push({ at: () => [a, b], put }); } else steps.push({ put });
    }
    const lag = s % 4;
    const { phone, page } = run(STARTS[rnd(STARTS.length)], steps, (next, prev) => { n += 1; return judge(prev, next, bad); }, lag, s % 8 < 4 ? 'kept' : 'end');
    if (phone !== page) split.push(`${phone} ${page}`);
  }
  say(`D random: ${n} steps, box and page differ at the end ${split.length}`);
  bad.forEach((l, k) => { say(`   ${k}: ${l.length}`); l.slice(0, 14).forEach((x) => say(`      ${x}`)); });
  expect(split.length).toBe(0);
  expect([...bad.keys()].filter((k) => k !== 'a date out of a text that was none' && k !== 'digits changed')).toEqual([]);
});

it('E: an autofill or a paste, whole, into an empty box, over a date, and past the limit', () => {
  for (const text of ['10/15/2026', '10/15/2026\n', '10/15/2026\r\n', '10/15/2026 ', ' 10/15/2026', '\n10/15/2026', '\t7/4/2027', '7/4/2027\n', '7/4/2027 ', ' 7/4/2027 ', '\u200e10/15/2026', '10 / 15 / 2026', '10 15 2026', '10-15-2026', '10.15.2026', '10152026', '2026-10-15', 'October 15, 2026', '10/15/26', '15/10/2026', '5/10/2026', '10/15/2026 to 11/12/2026', '1/5/2026 to 2/1/2026', '1/5/20', '10/15/202']) {
    const cut = [run('', [{ put: text }], head).page, run('10/05/2026', [{ at: () => [0, 10], put: text }], head).page, run('10/1', [{ put: text }], head).page];
    const whole = head(text, '10/05/2026');
    say(`E ${JSON.stringify(text)}: empty ${JSON.stringify(cut[0])} ${typedDateToIso(cut[0])}; over ${JSON.stringify(cut[1])} ${typedDateToIso(cut[1])}; behind 10/1 ${JSON.stringify(cut[2])} ${typedDateToIso(cut[2])}; past the limit ${JSON.stringify(whole)} ${typedDateToIso(whole)}`);
    for (const box of [...cut, whole]) expect(typedDateToIso(box)).toBe(reads(box));
  }
});

it('F: with digits and the delete key alone nobody is stuck: how many keys lead back to a whole date', () => {
  const seen = new Map<string, number>();
  const digitsOnly = (box: string) => {
    const list: string[] = [];
    for (let a = 0; a <= box.length; a += 1) for (let b = a; b <= box.length; b += 1) {
      if (a < b || a > 0) list.push(box.slice(0, a === b ? a - 1 : a) + box.slice(b));
      if (box.length - (b - a) < 10) for (const k of '15') list.push(box.slice(0, a) + k + box.slice(b));
    }
    return [...new Set(list)];
  };
  for (const start of ['10/05/2026', '1/11/2027']) for (const one of digitsOnly(start)) {
    const box = head(one, start);
    seen.set(box, 0);
    digitsOnly(box).forEach((two, i) => { if (i % 17 === 0) seen.set(head(two, box), 0); });
  }
  const WANT = '10152026';
  let most = 0;
  let worst = '';
  const stuck: string[] = [];
  for (const box of seen.keys()) {
    // From the end: delete, then the digits that are missing.
    let best = Infinity;
    let left = box;
    for (let away = 0; away <= 11; away += 1) {
      if (away) left = run(left, [{ at: (b) => [b.length, b.length], put: '<' }], head).page;
      for (let from = 0; from <= 8; from += 1) {
        const end = run(left, first((b) => [b.length, b.length], keys(WANT.slice(from) || '6')), head).page;
        if (typedDateToIso(end) === '2026-10-15') best = Math.min(best, away + 8 - from);
      }
    }
    if (best === Infinity) stuck.push(box);
    else if (best > most) { most = best; worst = box; }
  }
  const all = run('1005/2026', [{ at: () => [0, 10], put: '1' }, ...keys('0152026')], head).page;
  say(`F ${seen.size} boxes: stuck ${stuck.length} ${stuck.slice(0, 5).join(' ')}; most keys back ${most} from ${worst}; all marked and typed anew ${all}`);
  let box = '1005/2026';
  let presses = 0;
  while (box !== '1005' && presses < 12) { box = run(box, [{ at: (b) => [b.length, b.length], put: '<' }], head).page; presses += 1; }
  say(`F 1005/2026: ${presses} deletes to ${box}, then 2026 gives ${run(box, keys('2026'), head).page}`);
  expect(stuck).toEqual([]);
  expect(all).toBe('10/15/2026');
});
