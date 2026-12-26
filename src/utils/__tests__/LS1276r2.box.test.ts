/** LS round 2 on US-UNITS-M: the box of the start date, with a phone, a reader and a set of ways of my own. Never merge. */
import * as fs from 'fs';
import { formatDate, typeDate, typedDateToIso } from '../date';

const say = (s: string) => fs.writeSync(2, `\nLSR ${s}\n`);
type Answer = (next: string, prev: string) => string;
const LEN = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const leap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const iso = (m: number, d: number, y: number) =>
  m >= 1 && m <= 12 && d >= 1 && d <= LEN[m - 1] + (m === 2 && leap(y) ? 1 : 0) && y >= 100
    ? `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}` : null;
/** What a person reads in a box: month, day, a year of four digits. No code of the app in it. */
function eye(box: string): string | null {
  const p = box.split('/');
  if (p.length !== 3 || !p.every((x) => /^[0-9]+$/.test(x)) || p[0].length > 2 || p[1].length > 2 || p[2].length !== 4) return null;
  return iso(Number(p[0]), Number(p[1]), Number(p[2]));
}
/** What stands in a paste: a date with any sign, or eight digits, a time or a line end behind it. */
function loose(text: string): string | null {
  const t = text.trim();
  const a = t.match(/^([0-9]{1,2})[/.-]([0-9]{1,2})[/.-]([0-9]{4})([^0-9]|$)/) ?? t.match(/^([0-9]{2})([0-9]{2})([0-9]{4})([^0-9]|$)/);
  return a ? iso(Number(a[1]), Number(a[2]), Number(a[3])) : null;
}

/** The box at b5cd2baa. */
const parted = (next: string) => {
  const parts = next.split(/[/.-]+/).map((part) => part.replace(/\D/g, ''));
  let box = '';
  for (let i = 0; i < 2; i += 1) {
    let part = parts[i] ?? '';
    if (part.length > 2) { parts[i + 1] = part.slice(2) + (parts[i + 1] ?? ''); part = part.slice(0, 2); }
    if (part.length === 1 && parts.length > i + 1) part = `0${part}`;
    if (part.length < 2) return box + part;
    box += `${part}/`;
  }
  return box + (parts[2] ?? '').slice(0, 4);
};
const old = (extra: (next: string, prev: string) => boolean): Answer => (next, prev) => {
  if (prev === `${next}/`) return next.slice(0, -1);
  if (next.length < prev.length) {
    let same = 0;
    while (same < next.length && next[same] === prev[same]) same += 1;
    if (prev.endsWith(next.slice(same))) return next;
  }
  return extra(next, prev) ? next : parted(next);
};
const ALGOS: Record<string, Answer> = {
  head: typeDate,
  'b5cd2baa': old(() => false),
  // LO's fix as written: both slashes in prev, next still in the form 2/2/4, one part differs.
  'fix of LO': old((next, prev) => {
    const [a, b] = [next.split('/'), prev.split('/')];
    return b.length === 3 && /^\d{0,2}\/\d{0,2}\/\d{0,4}$/.test(next) && a.filter((x, i) => x !== b[i]).length === 1;
  }),
  // The fix of LS as written: exactly one letter put in, and a slash that stood in prev follows it.
  'fix of LS': old((next, prev) => {
    let s = 0; while (s < next.length && next[s] === prev[s]) s += 1;
    let e = next.length, o = prev.length;
    while (e > s && o > s && next[e - 1] === prev[o - 1]) { e -= 1; o -= 1; }
    return e - s === 1 && /\d/.test(next[s]) && next[s + 1] === '/' && prev[o] === '/';
  }),
};

/** A phone of my own: the field holds its text and a mark; the page answers after a burst of keys, never in between. */
class Phone {
  field: string; page: string; a: number; b: number;
  constructor(start: string, readonly answer: Answer, readonly caret: 'end' | 'kept') { this.field = this.page = start; this.a = this.b = start.length; }
  mark(a: number, b = a) { this.a = Math.min(a, this.field.length); this.b = Math.min(b, this.field.length); return this; }
  /** Every key of the burst reaches the field before the page has answered the first. */
  burst(keys: string[]) {
    const seen: string[] = [];
    for (const k of keys) {
      let { a, b } = this;
      if (k === '<') { if (a === b) a = Math.max(0, a - 1); if (a === b) continue; this.field = this.field.slice(0, a) + this.field.slice(b); this.a = this.b = a; }
      else {
        const fits = k.slice(0, Math.max(0, 10 - (this.field.length - (b - a))));
        if (!fits) continue;
        this.field = this.field.slice(0, a) + fits + this.field.slice(b); this.a = this.b = a + fits.length;
      }
      seen.push(this.field);
    }
    for (const t of seen) this.page = this.answer(t, this.page);
    if (this.page !== this.field) {
      const behind = this.field.length - this.a;
      this.field = this.page;
      this.a = this.b = this.caret === 'end' ? this.page.length : Math.max(0, this.page.length - behind);
    }
    return this;
  }
  keys(keys: string[]) { for (const k of keys) this.burst([k]); return this; }
}
const plain: Answer = (next) => next;
const CARETS = ['end', 'kept'] as const;

it('2, 4: my own ways to change a date, on a keyboard with a slash and on one without', () => {
  const starts = ['10/05/2026', '7/4/2026', '12/31/2026', '1/11/2026', '02/28/2027', '10/5/2026', '09/30/2026', '11/2/2026', '03/09/2026'];
  const months = ['01', '1', '2', '02', '09', '10', '11', '12'];
  const days = ['1', '01', '3', '09', '10', '15', '19', '22', '30', '31'];
  const years = ['2026', '2027', '2030'];
  type Step = [number, number, string[]];
  type Way = { from: string; steps: Step[]; want: string | null; full: boolean; name: string };
  const ways: Way[] = [];
  const at = (t: string) => { const p = t.split('/'); return [[0, p[0].length], [p[0].length + 1, p[0].length + 1 + p[1].length], [t.length - 4, t.length]]; };
  const joined = (t: string, i: number, v: string) => t.split('/').map((x, j) => (j === i ? v : x)).join('/');
  const push = (name: string, from: string, steps: Step[], want: string, full = false) => ways.push({ name, from, steps, want: eye(want), full });
  for (const from of starts) {
    const w = at(from);
    [months, days, years].forEach((news, i) => news.forEach((v) => {
      const [a, b] = w[i];
      const n = b - a;
      const want = joined(from, i, v);
      const dels = Array<string>(n).fill('<');
      push('marked, typed over', from, [[a, b, [...v]]], want);
      push('marked, pasted over', from, [[a, b, [v]]], want);
      push('deleted from behind, typed', from, [[b, b, [...dels, ...v]]], want);
      push('deleted, cursor lost and put back', from, [[b, b, dels], [a, a, [...v]]], want);
      push('new digits first, old ones deleted behind them', from, [[a, a, [...v]], [a + v.length + n, a + v.length + n, dels]], want);
      if (n === v.length) for (let k = 0; k < n; k += 1) push('digit by digit, each marked', from, Array.from({ length: n }, (_, q) => [a + ((k + q) % n), a + ((k + q) % n) + 1, [v[(k + q) % n]]] as Step), want);
      if (n > 1) push('only the last digit', from, [[b, b, ['<', v[v.length - 1]]]], joined(from, i, from.slice(a, b - 1) + v[v.length - 1]));
      if (i < 2) {
        push('one delete too many: the slash goes too', from, [[b + 1, b + 1, ['<', ...dels, ...v]]], want);
        push('one delete too many, the slash typed again', from, [[b + 1, b + 1, ['<', ...dels, ...v, '/']]], want, true);
        push('marked with its slash, typed with one', from, [[a, b + 1, [...v, '/']]], want, true);
        push('marked with its slash, typed without', from, [[a, b + 1, [...v]]], want);
        push('from here to the end marked, the rest typed', from, [[a, from.length, [...v.padStart(2, '0'), ...(i === 0 ? from.split('/')[1].padStart(2, '0') : ''), ...from.slice(-4)]]], want);
      }
    }));
    for (const m of ['2', '12', '01']) for (const d of ['7', '15', '30']) {
      const wantBoth = joined(joined(from, 0, m), 1, d);
      const [[a, b], [c, e]] = w;
      push('day, then month', from, [[e, e, [...Array<string>(e - c).fill('<'), ...d]], [b, b, [...Array<string>(b - a).fill('<'), ...m]]], wantBoth);
      push('month, then day', from, [[a, b, [...m]], [c + m.length - (b - a), e + m.length - (b - a), [...d]]], wantBoth);
      push('month and day marked, typed with a slash', from, [[a, e, [...m, '/', ...d]]], wantBoth, true);
      push('month and day marked, typed without a slash', from, [[a, e, [...m, ...d]]], wantBoth);
      push('all marked, typed', from, [[0, from.length, [...m.padStart(2, '0'), ...d.padStart(2, '0'), ...from.slice(-4)]]], wantBoth);
      for (const tail of ['', ' ', '\n', ' 9:00']) for (const sep of ['/', '-', '.']) push('all marked, pasted', from, [[0, from.length, [[m, d, from.slice(-4)].join(sep) + tail]]], wantBoth, true);
    }
  }
  const out: Record<string, { other: number; refused: number; names: Record<string, number>; first: string[] }> = {};
  let total = 0, held = 0;
  for (const [name, answer] of Object.entries(ALGOS)) {
    const r = (out[name] = { other: 0, refused: 0, names: {}, first: [] as string[] });
    for (const caret of CARETS) for (const way of ways) {
      const run = (a: Answer) => { const p = new Phone(way.from, a, caret); for (const [x, y, keys] of way.steps) p.mark(x, y).keys(keys); return p.page; };
      const flat = eye(run(plain));
      const box = run(answer);
      const sent = typedDateToIso(box);
      if (name === 'head') { total += 1; if (flat) held += 1; if (sent !== eye(box)) r.first.push(`READ ${box} ${sent}`); }
      if (sent && sent !== (flat ?? way.want)) { r.other += 1; r.names[way.name] = (r.names[way.name] ?? 0) + 1; if (r.first.length < 6) r.first.push(`${way.name}: ${way.from} ${JSON.stringify(way.steps)} box ${box} plain ${flat} want ${way.want}`); }
      else if (!sent && flat) { r.refused += 1; if (name === 'head' && r.first.length < 6) r.first.push(`REFUSED ${way.name}: ${way.from} ${JSON.stringify(way.steps)} box ${box}`); }
    }
  }
  say(`ways ${total}, of them a plain box holds a date in ${held}`);
  for (const [name, r] of Object.entries(out)) { say(`${name}: another date ${r.other}, a readable date refused ${r.refused}, by way ${JSON.stringify(r.names)}`); r.first.slice(0, 6).forEach((x) => say(`   ${x}`)); }
  expect(out.head.other).toBe(0);
  expect(out.head.refused).toBe(0);
}, 120_000);

it('2: every text I can reach, every mark, every key: what is sent is what is read', () => {
  const seeds = ['10/05/2026', '', '7/4/2026', '12/31/2026', '1/05/202', '01/11/2026', '1005/2026', '10/052026', '10052026'];
  const puts = ['0', '1', '2', '6', '/', '-', '.', ' ', '\n', '<', '15', '2026', '10/', '/5/', '7/4/2027', '1/1/2027 9:00', '07042027', ' 7/4/2027', '7/4/2027\n', '5/1/26 10:00', '2026-10-05', '10/15/2026'];
  const seen = new Set(seeds); const queue = [...seeds];
  const odd = new Map<string, string[]>(); let n = 0; let sentN = 0; const t0 = Date.now();
  const note = (k: string, s: string) => { const l = odd.get(k) ?? []; l.push(s); odd.set(k, l); };
  while (queue.length && Date.now() - t0 < 75_000) {
    const prev = queue.shift() as string;
    for (let a = 0; a <= prev.length; a += 1) for (let b = a; b <= prev.length; b += 1) for (const put of puts) {
      const p = new Phone(prev, plain, 'end').mark(a, b).burst([put]);
      if (p.field === prev && put !== '<') continue;
      const next = p.field;
      if (next === prev) continue;
      const box = typeDate(next, prev);
      n += 1;
      const sent = typedDateToIso(box);
      if (sent !== eye(box)) note('A the box reads another day than is sent', `${prev} -> ${next} -> ${box} ${sent}`);
      if (box.length > 10) note('B longer than ten letters', `${prev} -> ${next} -> ${box}`);
      const read = eye(next);
      if (read && sent !== read) note('C a readable date changed or refused', `${prev} -> ${next} -> ${box} ${sent}`);
      if (sent) sentN += 1;
      if (!read && sent && sent !== loose(next) && !(eye(prev) === sent && next.startsWith(prev))) note('D a date out of a text that is none', `${JSON.stringify(prev)} -> ${JSON.stringify(next)} -> ${box}`);
      if (!read && !sent && loose(next)) note('E a paste a person can read, refused', `${JSON.stringify(prev)} -> ${JSON.stringify(next)} -> ${box}`);
      if (!seen.has(box)) { seen.add(box); queue.push(box); }
    }
  }
  say(`walk: ${n} changes from ${seen.size - queue.length} texts, ${sentN} with a date, left in the queue ${queue.length}`);
  for (const [k, l] of [...odd].sort()) { say(`   ${k}: ${l.length}`); for (let i = 0; i < l.length && i < 14 * Math.ceil(l.length / 14); i += Math.ceil(l.length / 14)) say(`      ${l[i]}`); }
  expect([...odd.keys()].filter((k) => 'ABC'.includes(k[0]))).toEqual([]);
}, 200_000);

/** Every way to cut `keys` into bursts. */
function* cuts(keys: string[]): Generator<string[][]> {
  for (let bits = 0; bits < 1 << Math.max(0, keys.length - 1); bits += 1) {
    const groups: string[][] = [[keys[0]]];
    for (let i = 1; i < keys.length; i += 1) (bits >> (i - 1)) & 1 ? groups.push([keys[i]]) : groups[groups.length - 1].push(keys[i]);
    yield groups;
  }
}
it('2: fingers faster than the page: every way to cut the keys into bursts', () => {
  const wrong: string[] = []; let n = 0; const none = new Map<string, number>();
  const go = (name: string, start: string, a: number, b: number, keys: string[], want: string) => {
    for (const caret of CARETS) for (const groups of cuts(keys)) {
      const p = new Phone(start, typeDate, caret).mark(a, b);
      for (const g of groups) p.burst(g);
      n += 1;
      const sent = typedDateToIso(p.page);
      if (p.page !== p.field) wrong.push(`${name}: the field ${p.field} is not the page ${p.page}`);
      if (sent !== eye(want)) (sent ? wrong.push(`${name} ${caret} ${JSON.stringify(groups)}: ${p.page}`) : none.set(`${name} ${caret}, ends ${p.page}`, (none.get(`${name} ${caret}, ends ${p.page}`) ?? 0) + 1));
    }
  };
  for (const d of ['10152026', '01112026', '11112026', '12312026']) { const w = `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`; go(`digits ${d}`, '', 0, 0, [...d], w); go(`over the old ${d}`, '10/05/2026', 0, 10, [...d], w); }
  for (const d of ['10/15/2026', '1/5/2026', '7/4/2027', '1-5-2026', '01/05/2026', '11.1.2026']) go(`with signs ${d}`, '', 0, 0, [...d], d.replace(/[-.]/g, '/'));
  for (const d of ['15', '7', '26', '09']) { go(`day, two deletes, ${d}`, '10/05/2026', 5, 5, ['<', '<', ...d], `10/${d}/2026`); go(`day marked, ${d}`, '10/05/2026', 3, 5, [...d], `10/${d}/2026`); go(`month, two deletes, ${d}`, '10/05/2026', 2, 2, ['<', '<', ...(d === '15' || d === '26' ? '12' : d)], `${d === '15' || d === '26' ? '12' : d}/05/2026`); }
  // Quick deletes from the end, then a look, then the rest typed.
  let looks = 0;
  for (const caret of CARETS) for (let k = 1; k <= 10; k += 1) for (const groups of cuts(Array<string>(k).fill('<'))) {
    const p = new Phone('10/05/2026', typeDate, caret);
    for (const g of groups) p.burst(g);
    const target = '10/15/2026';
    let guard = 0;
    while (!target.startsWith(p.page) && guard < 12) { p.mark(p.field.length).keys(['<']); guard += 1; }
    const rest = target.slice(p.page.length).replace(/\//g, '');
    p.mark(p.field.length).keys([...rest]);
    looks += 1; n += 1;
    if (typedDateToIso(p.page) !== eye(target)) wrong.push(`quick deletes ${JSON.stringify(groups)}: ${p.page}`);
  }
  say(`bursts: ${n} ways, ${looks} with a look, wrong ${wrong.length}`); wrong.slice(0, 12).forEach((x) => say(`   ${x}`));
  say(`bursts that end in no date: ${[...none.values()].reduce((a, b) => a + b, 0)}`); [...none].slice(0, 12).forEach(([k, v]) => say(`   ${k}: ${v}`));
  expect(wrong).toEqual([]);
}, 120_000);

it('3: the shortest way out on a keyboard without a slash', () => {
  const keys = ['<', ...'0123456789'];
  const out = (from: string, cursor: number, goal: (box: string) => boolean, caret: 'end' | 'kept') => {
    let front = [{ t: from, c: cursor, path: '' }]; const seen = new Set([`${from}|${cursor}`]);
    for (let step = 0; step < 14; step += 1) {
      const nextFront: typeof front = [];
      for (const s of front) {
        if (goal(s.t)) return `${step} taps:${s.path}`;
        const add = (t: string, c: number, what: string) => { const id = `${t}|${c}`; if (!seen.has(id)) { seen.add(id); nextFront.push({ t, c, path: `${s.path} ${what}` }); } };
        for (let c = 0; c <= s.t.length; c += 1) if (c !== s.c) add(s.t, c, `cursor@${c}`);
        for (const k of keys) { const p = new Phone(s.t, typeDate, caret).mark(s.c).keys([k]); if (p.page !== s.t) add(p.page, p.a, k); }
      }
      front = nextFront;
      if (seen.size > 200_000) return `not found in ${step} taps, ${seen.size} states`;
    }
    return 'not in 14 taps';
  };
  for (const [from, c] of [['1005/2026', 2], ['10/052026', 5], ['10052026', 2], ['705/2026', 1], ['7/42026', 3]] as const) {
    say(`out of ${from}: to any real date, ${out(from, c, (b) => !!eye(b), 'kept')}`);
    const d = from.replace(/\D/g, '');
    const same = d.length === 8 ? iso(+d.slice(0, 2), +d.slice(2, 4), +d.slice(4)) : from[0] === '7' ? (from.includes('05') ? '2026-07-05' : '2026-07-04') : null;
    say(`   to the same date, ${out(from, c, (b) => eye(b) === same, 'kept')}`);
    // The plain way: a tap at the end, delete until only the start is left, type the rest.
    const p = new Phone(from, typeDate, 'kept'); let taps = 1;
    const target = same ? `${same.slice(5, 7)}/${same.slice(8)}/${same.slice(0, 4)}` : '';
    while (eye(p.page) !== same && taps < 40) {
      const digits = p.page.replace(/\D/g, ''); const want = target.replace(/\D/g, '');
      const good = target.startsWith(p.page) || (/^\d{0,4}$/.test(p.page) && want.startsWith(digits));
      p.keys([good ? want[digits.length] : '<']);
      taps += 1;
    }
    say(`   from the end, by hand: ${taps} taps, ${p.page}`);
  }
}, 300_000);

it('2: pastes a phone brings: spaces, a line end, marks nobody sees, an autofill', () => {
  for (const [name, text] of [['space before', ' 7/4/2027'], ['spaces after', '7/4/2027  '], ['line end', '7/4/2027\n'], ['line end before', '\n7/4/2027'], ['tab', '7/4/2027\t'], ['hard space', '\u00a07/4/2027'], ['mark before (left to right)', '\u200e7/4/2027'], ['mark after', '7/4/2027\u200e'], ['isolates', '\u20687/4/2027\u2069'], ['ten letters and a space before', ' 10/15/2026'], ['ten letters and a line end', '10/15/2026\n'], ['spaced', '7 / 4 / 2027'], ['words', 'July 4, 2027'], ['day first', '31/12/2026'], ['points', '4.7.2027'], ['compact ISO', '20270704'], ['ISO', '2027-07-04'], ['two digits of a year', '7/4/27'], ['a phone number', '5551234567'], ['a range', '7/4/2027-7/9/2027']] as const) {
    const res = ([['', 0, 0], ['10/05/2026', 0, 10], ['1005/2026', 0, 9], ['10/', 3, 3]] as const).map(([start, a, b]) => { const p = new Phone(start, typeDate, 'end').mark(a, b).burst([text]); expect(typedDateToIso(p.page)).toBe(eye(p.page)); return `${JSON.stringify(p.page)} ${typedDateToIso(p.page)}`; });
    say(`paste ${name}: ${res.join(' | ')}`);
  }
});

it('1: each day of three years, short and full, in this zone', () => {
  const M = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  const bad: string[] = [];
  for (let t = Date.UTC(2026, 0, 1); t < Date.UTC(2029, 0, 1); t += 86_400_000) {
    const d = new Date(t); const day = d.toISOString().slice(0, 10); const [m, n] = [M[d.getUTCMonth()], d.getUTCDate()];
    if (formatDate(day, 'short') !== `${m.slice(0, 3)} ${n}` || formatDate(day, 'full') !== `${m} ${n}, ${d.getUTCFullYear()}`) bad.push(day);
  }
  expect(bad).toEqual([]);
});
