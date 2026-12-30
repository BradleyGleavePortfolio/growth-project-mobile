// @ts-nocheck -- a seat's own tool, not for the branch
import * as library from '@testing-library/react-native';
import { screen, within } from '@testing-library/react-native';
import { BackHandler } from 'react-native';
import { HapticService } from '../../../../../ui/haptics/haptics.service';
import { exerciseById } from '../../../../../utils/workout/exerciseSearch';
import { answer, asked, away, begin, button, choose, end, lastTime, move, onThisPhone, open, page, reopen, tap, typeIn, wait, world, writes } from '../../../../../testSupport/lineWorkoutLs';
import { workoutApi } from '../../../../../services/api';

const FROM = Number(process.env.WALK_FROM ?? 1);
const COUNT = Number(process.env.WALK_COUNT ?? 20);
const STEPS = Number(process.env.WALK_STEPS ?? 32);
const TURNS = process.env.WALK_TURNS === '1'; // leans toward two exercises in turn
const SWAPS = process.env.WALK_SWAPS === '1'; // leans toward supersets with an exercise swapped away, and its old sets
const CARRY = process.env.WALK_CARRY === '1'; // leans toward weights that are typed or carried, with last time's beside them, and toward closing the app
const tally: Record<string, number> = {};
const count = (what: string) => { tally[what] = (tally[what] ?? 0) + 1; };
const say = (text: string) => text.replace(/\u00a0/g, ' ');

let backs = [];
let buzz;
beforeEach(() => {
  begin(library);
  backs = [];
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation(((_n, cb) => { backs.push(cb); return { remove: () => { backs = backs.filter((one) => one !== cb); } }; }) as never);
  buzz = jest.spyOn(HapticService, 'heavyImpact').mockImplementation(async () => undefined as never);
});
afterEach(end);
afterAll(() => console.log('TALLY', FROM, COUNT, JSON.stringify(tally)));

const rng = (seed) => () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

/** What was typed and tapped, kept by plain rules. */
class Model {
  ex = []; picked = null; behind = null; listSets = null; ordering = false; rest = null; hold = null; open = false; order = 1; slow = false; had = true; restsOver = 0; late = 0; holdsOver = 0;
  own = false; went = null; note = ''; coach = '';
  blocks() { const out = []; this.ex.forEach((e, i) => { const was = this.ex[i - 1]; if (e.group != null && was && was.group === e.group) out[out.length - 1].push(i); else out.push([i]); }); return out; }
  blockOf(i) { return this.blocks().find((b) => b.includes(i)); }
  round(i, s) { return this.ex[i].sets[s].round ?? s; }
  firstOpen(i) { const e = this.ex[i]; return e.away || e.skipped ? -1 : e.sets.findIndex((s) => !s.done); }
  openRound(i) { const f = this.firstOpen(i); return f < 0 ? Infinity : this.round(i, f); }
  next(from = 0) {
    const blocks = this.blocks(); const first = Math.max(0, blocks.findIndex((b) => b.includes(from)));
    for (let k = 0; k < blocks.length; k += 1) {
      const b = blocks[(first + k) % blocks.length];
      let best = null;
      for (const i of b) if (this.openRound(i) < (best === null ? Infinity : this.openRound(best))) best = i;
      if (best !== null) return { i: best, s: this.firstOpen(best) };
    }
    return null;
  }
  last() { let best = null; this.ex.forEach((e, i) => e.sets.forEach((s, k) => { if (s.done && (!best || s.order > best.o)) best = { i, s: k, o: s.order }; })); return best && { i: best.i, s: best.s }; }
  still(p) { return p && this.ex[p.i]?.id === p.id ? p : null; }
  cursor() { return this.still(this.picked); }
  under() { return this.still(this.cursor()?.under ?? null); }
  isDone(at) { return this.ex[at.i].sets[at.s]?.done; }
  uidAt(at) { return at ? this.ex[at.i].sets[at.s].uid : null; }
  last_(i, s) { return this.slow ? undefined : this.ex[i].last[s]; }
  front() { const c = this.cursor(); if (c && this.ex[c.i].sets[c.s]) return { i: c.i, s: c.s }; const l = this.last(); return this.next(l ? l.i : 0) ?? l; }
  place(at) { return at ? `${this.ex[at.i].id}-${this.ex.slice(0, at.i).filter((e) => e.id === this.ex[at.i].id).length}-${at.s}` : null; }
  /** A done set lies over the one to do that was picked; whoever asks for one to do, or for the next one, starts anew. */
  pick(at) {
    const c = this.cursor();
    let under = null;
    if (at && this.isDone(at)) {
      under = c && this.isDone(c) === false ? { i: c.i, s: c.s, id: c.id } : this.under();
      // What the person sees before a done set is opened: that is what has to be there after it, by the set itself, not by its place.
      const f = this.front();
      if (!this.went && (!f || !this.isDone(f))) { this.went = { rest: !!this.rest && !c, uid: this.uidAt(f), restEnds: this.rest?.ends }; count(c ? 'a done set opened over a picked one' : 'a done set opened over the next one'); }
    } else this.went = null;
    this.picked = at && { i: at.i, s: at.s, id: this.ex[at.i].id, under }; this.shut();
  }
  shut() { this.behind = null; this.listSets = null; this.ordering = false; }
  /** "Done" on a done set, or Back from it. */
  up() { this.picked = this.under(); this.shut(); }
  /** After anything: the hold belongs to the set in front, and the last page opens once when nothing is left. */
  settle() {
    if (!this.open) { const todo = !!this.next(); if (this.had && !todo && this.last()) this.finish(); this.had = todo; } else this.had = !!this.next();
    if (this.hold && (this.open || this.hold.place !== this.place(this.front()))) { this.hold = null; count('a hold cut by another set in front'); }
  }
  finish() { this.rest = null; this.open = true; this.went = null; this.picked = null; this.behind = null; this.listSets = null; this.ordering = false; }
  weight(i, s, w) { const { sets } = this.ex[i]; sets.forEach((x) => { if (x.from === sets[s].uid && x !== sets[s]) x.w = w; }); sets[s].w = w; sets[s].from = null; }
  done(i, s, now) {
    this.went = null;
    const e = this.ex[i]; const set = e.sets[s];
    set.done = true; e.skipped = false; set.order = this.order += 1; set.from = null;
    if (!e.body && !e.timed && set.w > 0) e.sets.forEach((x, k) => { if (k > s && !x.done && x.w <= 0 && !x.zero && !x.z.includes('weight') && !this.last_(i, k)) { x.w = set.w; x.from = set.uid; } });
    if (!this.next()) this.finish();
    else if (this.blockOf(i).every((o) => o === i || this.openRound(o) !== this.round(i, s))) { if (e.rest > 0) this.rest = { ends: now + e.rest * 1000 }; } else this.rest = null;
  }
  undone(i, s) { this.went = null; const e = this.ex[i]; e.sets[s].done = false; e.skipped = false; this.rest = null; if (e.sets[s].started) e.sets[s].r = e.sets[s].started; }
  doneIn(list) { return list.flatMap((i) => this.ex[i].sets.flatMap((s, k) => (s.done ? [{ i, s: k }] : []))); }
  view() { return this.ex.map((e) => [e.name, !!e.skipped, e.note ?? '', e.sets.map((s) => `${s.w}x${s.r}${s.done ? '*' : ''}`).join(' ')]); }
  /** What the page has to say of a set that is not done: its own number, a 0 that somebody meant, last time's, or no weight at all. */
  shows(i, s) {
    const e = this.ex[i]; const x = e.sets[s]; const last = this.last_(i, s); const meant = x.zero || x.z.includes('weight');
    const w = x.w > 0 || meant ? x.w : last?.[0] ?? 0; const r = x.r > 0 ? x.r : x.z.includes('reps') ? 0 : last?.[1] ?? 0;
    const n = e.timed ? `${r} ${r === 1 ? 'second' : 'seconds'}` : `${r} ${r === 1 ? 'time' : 'times'}`;
    return `${w > 0 || (meant && !e.body && !e.timed) ? `${w} ${w === 1 ? 'pound' : 'pounds'}, ` : ''}${n}`;
  }
  words(i, s) { const e = this.ex[i]; const x = e.sets[s]; const n = e.timed ? `${x.r} sec` : `${x.r} ${x.r === 1 ? 'time' : 'times'}`; return x.w <= 0 && (e.body || e.timed) ? n : `${x.w} lb, ${n}`; }
}

let uid = 0;
const POOL = [
  { id: 'seed:legs-001', name: 'Goblet Squat', weight: 35 }, { id: 'seed:pull-004', name: 'Dumbbell Row', weight: 40 }, { id: 'seed:push-003', name: 'Push-up', weight: 0, body: true },
  { id: 'seed:core-009', name: 'Side Plank', unit: 'seconds', reps: 40, timed: true }, { id: 'zz-1', name: 'Zed Press', weight: null }, { id: 'zz-2', name: 'Zed Curl', weight: null, hist: [27.5, 12] },
];
/** Last time: three sets, a ladder or one weight, for exercises with and without a coach's weight. */
const LADDER = [[40, 45, 50], [40, 40, 40], [30, 35], [25]];
const FREE = [
  { id: 'seed:legs-001', name: 'Goblet Squat', weight: null }, { id: 'seed:pull-004', name: 'Dumbbell Row', weight: null }, { id: 'seed:legs-001', name: 'Goblet Squat', weight: 35 }, { id: 'zz-3', name: 'Zed Row', weight: null },
];
const history = (name, weights, reps) => [{ id: `last-${name}`, exercises: [{ exercise_name: name, muscle_group: 'legs', sets_completed: weights.length, weight_per_set: weights, reps_per_set: weights.map(() => reps) }] }];
const NEW = Array.from({ length: 12 }, (_, i) => ({ id: `new-${i}`, name: `Nova ${'ABCDEFGHIJKL'[i]}`, muscle: 'back', equipment: 'cable' }));

async function walk(seed) {
  const r = rng(seed * 7919 + 13); const pickOf = (list) => list[Math.floor(r() * list.length)]; const chance = (p) => r() < p;
  const trail = [];
  const m = new Model();
  m.own = chance(0.15);
  const chosen = [...POOL].sort(() => r() - 0.5).slice(0, 1 + Math.floor(r() * 4));
  const rows = chosen.map((e) => ({ ...e, sets: 1 + Math.floor(r() * 4), rest: pickOf([0, 30, 60]) }));
  if (chance(0.12) && rows.length > 1) { rows.push({ ...rows[0], sets: 1 + Math.floor(r() * 3) }); count('an exercise twice'); }
  if (TURNS) { while (rows.length < 3) rows.push({ ...pickOf(POOL.filter((e) => !rows.some((o) => o.id === e.id))), sets: 3, rest: pickOf([0, 60]) }); rows.forEach((e) => { e.sets = 2 + Math.floor(r() * 3); }); }
  if (SWAPS) { while (rows.length < 2) rows.push({ ...pickOf(POOL.filter((e) => !rows.some((o) => o.id === e.id))), rest: 0 }); rows.splice(3); rows.forEach((e, i) => { e.sets = 2 + Math.floor(r() * 2); if (i < 2) e.superset = 'g1'; else e.superset = undefined; }); }
  if (process.env.WALK_HOLD) { const at = rows.findIndex((e) => e.timed); if (at >= 0) rows.splice(at, 1); rows.unshift({ ...POOL[3], sets: 1 + Math.floor(r() * 2), rest: 30 }); rows.splice(2); }
  for (let i = 1; i < rows.length; i += 1) if (rows[i].id !== rows[i - 1].id && chance(TURNS ? 0.25 : 0.5)) { const g = rows[i - 1].superset ?? `g${i}`; rows[i - 1].superset = g; rows[i].superset = g; }
  if (CARRY) {
    rows.splice(0, rows.length, ...[...FREE].sort(() => r() - 0.5).filter((e, i, all) => all.findIndex((o) => o.id === e.id) === i).slice(0, 1 + Math.floor(r() * 2)).map((e) => ({ ...e, sets: 3 + Math.floor(r() * 4), rest: pickOf([0, 0, 30]), ladder: chance(0.85) ? pickOf(LADDER) : null, lastReps: pickOf([8, 10, 12]) })));
    if (rows.length > 1 && chance(0.3)) rows.forEach((e) => { e.superset = 'g1'; });
  }
  world.history = rows.filter((e, i) => e.hist && rows.findIndex((o) => o.name === e.name) === i).flatMap((e) => lastTime(e.name, e.hist[0], e.hist[1]))
    .concat(rows.filter((e) => e.ladder).flatMap((e) => history(e.name, e.ladder, e.lastReps)));
  let arrive = null;
  const signal = () => { m.slow = chance(CARRY ? 0.4 : 0.15); arrive = null; if (m.slow) { workoutApi.getAll.mockImplementationOnce(() => new Promise((resolve) => { arrive = resolve; })); count('last time on a slow signal'); } };
  const arrives = async () => { trail.push('last time arrives'); await library.act(async () => { arrive({ data: world.history }); }); m.slow = false; m.arrivedOver = m.ex.some((e) => e.sets.some((x, k) => !x.done && x.from != null && e.last[k])); if (m.arrivedOver) count('last time arrives over a carried weight'); };
  signal();
  world.catalog = NEW;
  await open(rows.map(({ body: _b, timed: _t, hist: _h, ladder: _l, lastReps: _r, ...e }) => e), m.own);
  // Only the start is read from the phone: the numbers, the rests and the groups as the coach's workout was built.
  const start = await onThisPhone();
  m.ex = start.map((e, i) => ({ id: e.exerciseId, name: e.exerciseName, body: !!rows[i].body, timed: !!rows[i].timed, last: rows[i].hist ? Array.from({ length: 3 }, () => rows[i].hist) : rows[i].ladder ? rows[i].ladder.map((w) => [w, rows[i].lastReps]) : [], rest: e.restSec, ownRest: e.ownRestSec, group: e.superset, away: false, skipped: false, mine: m.own,
    sets: e.sets.map((s) => ({ uid: uid += 1, w: s.weight, r: s.reps, done: false, order: 0, zero: !!s.prescribedZero, from: null, round: undefined, started: 0, z: [] })) }));
  const fresh = [...NEW];
  const newSet = (w, reps) => ({ uid: uid += 1, w, r: reps, done: false, order: 0, zero: false, from: null, round: undefined, started: 0, z: [] });
  const zeroOf = (at) => m.ex[at.i].sets[at.s].z;
  /** What ran out by itself up to now. */
  const ranOut = () => {
    if (m.rest && Date.now() >= m.rest.ends) { m.rest = null; m.restsOver += 1; count('a rest ran out'); }
    if (m.hold && !m.hold.over && Date.now() >= m.hold.ends) { m.hold.over = true; m.holdsOver += 1; count('a hold ran out'); }
  };
  // A rest that ended in the very second of the next tap may give way before its clock has ticked: no buzz then, as on main.
  const T = async (id) => { const n = m.restsOver; await wait(1000); ranOut(); if (m.restsOver > n) { m.late += 1; count('a rest ended in the second of a tap'); } await tap(id, 0); };
  const back = () => library.act(async () => { for (const cb of [...backs].reverse()) if (cb()) return; throw new Error('nobody took Back'); });

  const swapNow = async (i) => { // the list of exercises is open
    const c = fresh.shift(); const was = m.cursor();
    await choose(c.name);
    const e = m.ex[i]; const sets = e.group != null ? e.sets.map((s, k) => ({ ...s, round: m.round(i, k) })) : e.sets;
    const left = sets.filter((s) => !s.done); const some = sets.filter((s) => s.done);
    const base = left.length || e.group == null ? left : sets;
    const n = { id: c.id, name: c.name, body: false, timed: false, last: [], rest: e.rest, ownRest: e.ownRest, group: e.group, away: false, skipped: false, mine: e.mine,
      sets: base.length ? base.map((s) => ({ ...newSet(0, s.r), round: e.group != null ? s.round : undefined })) : [newSet(0, 10), newSet(0, 10), newSet(0, 10)] };
    const at = some.length ? i + 1 : i;
    if (some.length) m.ex.splice(i, 1, { ...e, sets: some, away: e.group != null }, n); else m.ex.splice(i, 1, n);
    m.went = null; if (was) m.picked = { i: at, s: 0, id: c.id, under: null };
    count('swap');
  };
  const lone = () => { m.blocks().forEach((b) => { if (m.ex[b[0]].group != null && b.filter((i) => !m.ex[i].away).length < 2) b.forEach((i) => { const e = m.ex[i]; e.group = null; e.away = false; if (e.ownRest != null) e.rest = e.ownRest; e.sets.forEach((s) => { s.round = undefined; }); }); }); };

  const check = async () => {
    const phone = await onThisPhone();
    expect(writes.saved.mock.calls.at(-1)[1].workoutNotes ?? '').toBe(m.note);
    // The end of a rest or a hold may be told of up to a second late after the phone slept.
    if ((m.rest && Date.now() >= m.rest.ends) || (m.hold && !m.hold.over && Date.now() >= m.hold.ends)) { await wait(1000); ranOut(); if (m.rest && Date.now() >= m.rest.ends - 1) { await wait(1000); ranOut(); } }
    expect(phone.map((e) => [e.exerciseName, !!e.skipped, e.notes ?? '', e.sets.map((s) => `${s.weight}x${s.reps}${s.completed ? '*' : ''}`).join(' ')])).toEqual(m.view());
    // After the phone slept the clock of a rest ticks up to a second beside its end.
    if (buzz.mock.calls.length < m.restsOver + m.holdsOver) { await wait(1000); ranOut(); if (buzz.mock.calls.length < m.restsOver + m.holdsOver) await wait(1000); }
    const buzzes = buzz.mock.calls.length;
    expect({ buzzes, ok: buzzes >= m.restsOver + m.holdsOver - m.late && buzzes <= m.restsOver + 3 * m.holdsOver }).toEqual({ buzzes, ok: true });
    const at = m.front();
    if (m.open) { expect(page()).toBe('done'); return; }
    if (m.back) {
      const w0 = m.back; m.back = null;
      if (w0.rest && m.rest) { expect(page()).toBe('rest'); count('back at the rest'); } else if (w0.uid !== null) { expect(['back at', m.uidAt(at)]).toEqual(['back at', w0.uid]); expect(['now', 'pair'].includes(page())).toBe(true); count('back at the very set that was in front'); }
    }
    if (m.expectUnder) { count(m.uidAt(at) === m.expectUnder ? 'last set over a picked one removed: the picked one is in front' : 'FOUND: last set over a picked one removed: another one is in front'); m.expectUnder = null; }
    if (m.behind === 'list' || !at) { expect(page()).toBe(m.listSets ? 'sets' : 'list'); } else if (m.behind) expect(page()).toBe(m.behind);
    else if (m.rest && !m.cursor()) { expect(page()).toBe('rest'); return; } else {
      const both = m.blockOf(at.i).filter((i) => !m.ex[i].away && !m.ex[i].skipped);
      expect(page()).toBe(both.length > 1 ? 'pair' : 'now');
      const all = both.length > 1 ? m.blockOf(at.i).filter((i) => !m.ex[i].skipped) : [at.i];
      const of = Math.max(...all.flatMap((i) => m.ex[i].sets.map((_, s) => m.round(i, s)))) + 1;
      const label = `${both.length > 1 ? 'Round' : 'Set'} ${m.round(at.i, at.s) + 1} of ${of}`;
      expect([!!screen.queryByText(label), screen.getAllByRole('header').map((h) => h.props.children)]).toEqual([true, [m.ex[at.i].name]]);
      const set = m.ex[at.i].sets[at.s];
      expect(!!screen.queryByTestId('line-not-done')).toBe(set.done);
      if (set.done) expect(button()).toBe('Done');
      const shown = screen.queryByTestId('line-numbers');
      if (!set.done && shown && !m.hold) {
        expect(['in front', say(shown.props.accessibilityLabel).replace('. Change', '')]).toEqual(['in front', m.shows(at.i, at.s)]);
        const last = m.last_(at.i, at.s); count(set.w > 0 ? (set.from != null ? (last ? 'in front: a carried weight where last time had a set' : 'in front: a carried weight') : 'in front: its own weight') : set.z.includes('weight') ? 'in front: a typed 0' : last ? 'in front: last time\'s' : 'in front: no weight');
        expect(!!screen.queryByTestId('line-last')).toBe(!!last);
      }
      if (set.done && shown) expect(say(shown.props.accessibilityLabel)).toBe(`${m.words(at.i, at.s).replace(' lb', set.w === 1 ? ' pound' : ' pounds').replace(/ sec$/, set.r === 1 ? ' second' : ' seconds')}. Change`);
    }
    if (m.behind === 'menu') {
      const others = m.doneIn(m.blockOf(at.i)).filter((o) => o.i !== at.i || o.s !== at.s);
      const row = screen.queryByTestId('line-change-set');
      expect(row && row.props.accessibilityLabel).toBe(!others.length ? null : others.length === 1 && others[0].i === at.i ? `Change set ${m.round(at.i, others[0].s) + 1}` : 'Change set');
    }
    if (page() === 'sets') {
      const fromDots = m.behind === 'sets';
      const all = (fromDots ? m.blockOf(at.i) : m.listSets).flatMap((i) => m.ex[i].sets.map((s, k) => ({ i, s: k, done: s.done })));
      const line = ({ i, s }) => `Set ${m.round(i, s) + 1}, ${m.words(i, s)}`;
      const shown = within(screen.getByTestId('line-sets')).queryAllByRole('button').map((b) => say(b.props.accessibilityLabel)).slice(1);
      const want = fromDots ? all.filter((o) => o.done) : all;
      if (want.some((o) => !o.done)) count('a set to do stands in the list of the sets');
      expect(shown).toEqual(want.map(line));
    }
  };

  const step = async () => {
    const now = page(); const at = m.front();
    if (now === 'rest') {
      const left = m.rest.ends - Date.now();
      if (left < 3500) { trail.push('rest runs out'); await wait(left + 5); return; }
      const what = pickOf(['dots', 'dots', 'dots', 'button', ...(m.last() ? ['change'] : []), 'add', 'wait', 'lock']); trail.push(`rest:${what}`);
      if (what === 'dots') { await T('line-dots'); m.behind = 'menu'; }
      if (what === 'button') { await T('line-button'); m.rest = null; }
      if (what === 'change') { await T('line-change'); m.pick(m.last()); await second(); }
      if (what === 'add') { await T('line-add'); m.rest.ends += 30_000; }
      if (what === 'wait') await wait(Math.floor(r() * 25_000));
      if (what === 'lock') await lock();
      return;
    }
    if (now === 'now' || now === 'pair') {
      const set = m.ex[at.i].sets[at.s]; const counts = !!m.hold;
      const can = ['dots', 'dots', 'dots', 'button', 'button', 'button', 'wait', 'lock']; if (!counts) can.push('type', 'type', 'type'); if (set.done) can.push('undo'); if (!counts && !set.done && !m.ex[at.i].timed && screen.queryByTestId('line-last')) can.push('last'); const gone = SWAPS && m.ex.some((e) => e.away); if (gone) can.push('dots', 'dots', 'dots'); if (gone && m.ex[at.i].away && set.done) can.push('undo', 'undo', 'undo', 'undo'); if (m.cursor()) can.push('back'); if (chance(CARRY ? 0.25 : 0.08)) can.push('close', 'close', 'close');
      const what = pickOf(can); trail.push(`${now}(${m.ex[at.i].name} ${at.s + 1}${set.done ? '*' : ''}${m.cursor() ? ' picked' : ''}${counts ? ' counts' : ''}):${what}`);
      if (what === 'dots') { await T('line-dots'); m.behind = 'menu'; if (counts) count('dots over a hold that counts'); }
      if (what === 'last') { const [w, n] = m.last_(at.i, at.s); const now = Number(/([\d.]+) (time|second)/.exec(m.shows(at.i, at.s))[1]); await T('line-last'); set.z = set.z.filter((f) => f !== 'weight' && !(n < now && f === 'reps')); m.weight(at.i, at.s, w); if (n < now) set.r = n; count('last time taken'); }
      if (what === 'button') {
        const label = button();
        if (counts) expect(label).toBe('Done');
        await T('line-button');
        const t = Date.now();
        if (label === 'Start') { expect([m.ex[at.i].timed, set.done]).toEqual([true, false]); m.rest = null; m.hold = { place: m.place(at), ends: t + set.r * 1000, total: set.r }; count('hold'); return; }
        if (label === 'Add weight') { expect(set.w).toBe(0); return; }
        if (set.done) { const to = m.under(); goneBack(); m.up(); count(to ? 'Done on a changed set, back to a picked one' : 'Done on a changed set'); if (!to && !m.next()) m.finish(); if (chance(0.3)) { await wait(140); await library.fireEvent.press(screen.getByTestId('line-button')); count('a second tap on Done'); } return; }
        let zero = zeroOf(at);
        if (counts) { set.started = m.hold.total; set.r = Math.max(1, m.hold.total - Math.max(0, Math.ceil((m.hold.ends - t) / 1000))); m.hold = null; zero = ['reps']; }
        const last = m.last_(at.i, at.s);
        m.pick(null);
        if (last && set.w <= 0 && !set.zero && !zero.includes('weight')) m.weight(at.i, at.s, last[0]);
        if (last && set.r <= 0 && !zero.includes('reps')) set.r = last[1];
        m.done(at.i, at.s, t);
      }
      if (what === 'type') {
        const fields = ['weight', 'reps'].filter((f) => screen.queryByTestId(`line-${f}`) || screen.queryByTestId(`line-${f}-field`));
        const f = pickOf(fields);
        if (!screen.queryByTestId(`line-${f}-field`)) await T(`line-${f}`);
        const texts = f === 'weight' ? pickOf([['3', '35', '350'], ['3'], ['12.5'], ['60'], ['4', '45'], [''], ['0']]) : pickOf([['8'], ['1', '12'], ['1'], ['15'], ['7']]);
        trail.push(`  ${f} ${texts.join('>')}`);
        for (const text of texts) {
          await typeIn(f, text);
          const v = text === '' ? 0 : Number(text);
          set.z = [...set.z.filter((o) => o !== f), ...(text && !v ? [f] : [])];
          if (f === 'weight') m.weight(at.i, at.s, v); else set.r = v;
        }
        if (set.done) count('a number of a done set typed over');
      }
      if (what === 'undo') {
        await T('line-not-done'); m.undone(at.i, at.s); count('Not done');
        if (chance(0.6) && screen.queryByTestId('line-last')) { const ms = pickOf([60, 140, 300, 480]); trail.push(`  second tap ${ms} on Last time`); await wait(ms); await library.fireEvent.press(screen.getByTestId('line-last')); count('a second tap on Last time after Not done'); }
      }
      if (what === 'back') { await wait(700); await back(); ranOut(); if (set.done) goneBack(); else m.went = null; count(m.under() ? 'Back to a picked one' : 'Back from a picked set'); m.up(); }
      if (what === 'wait') await wait(Math.floor(r() * 50_000));
      if (what === 'lock') await lock();
      if (what === 'close') await close();
      return;
    }
    if (now === 'menu') {
      const e = m.ex[at.i]; const can = ['cross', 'back', 'all', ...(TURNS ? ['all', 'all', 'all', 'all'] : []), 'rest', 'wait', ...(chance(0.25) ? ['note', 'note', 'words', 'words'] : [])];
      if (screen.queryByTestId('line-change-set')) can.push(...Array(8).fill('change-set'));
      if (!e.away) { can.push('add-set', ...(process.env.WALK_HOLD && e.sets.at(-1).done ? ['add-set', 'add-set', 'add-set', 'add-set'] : [])); if (fresh.length && chance(0.6)) can.push('swap'); }
      if (SWAPS && !e.away && e.group != null && e.sets.some((s) => s.done) && fresh.length > 8) can.push(...Array(8).fill('swap'));
      if (SWAPS && m.ex.some((one) => one.away)) can.push(...Array(9).fill('all'));
      if (e.sets.length > 1) can.push('remove-set', ...(CARRY ? ['remove-set', 'remove-set', 'remove-set'] : []), ...(CARRY && e.sets.some((x) => !x.done && x.from != null) ? Array(8).fill('remove-set') : []));
      if (screen.queryByTestId('line-skip')) can.push('skip');
      if (screen.queryByTestId('line-remove') && chance(0.4)) can.push('remove');
      if (chance(0.15)) can.push('finish'); if (chance(0.08)) can.push('close');
      const what = pickOf(can); trail.push(`menu(${e.name} ${at.s + 1}):${what}`);
      if (what === 'cross') { await T('line-cross'); m.behind = null; }
      if (what === 'back') { await wait(700); await back(); m.behind = null; }
      if (what === 'all') { await T('line-all'); m.behind = 'list'; }
      if (what === 'wait') await wait(Math.floor(r() * 40_000));
      if (what === 'close') await close();
      if (what === 'note' || what === 'words') {
        await T(what === 'note' ? 'line-exercise-notes' : 'line-notes-row'); expect(page()).toBe('notes');
        const before = what === 'note' ? e.note ?? '' : m.note; expect(screen.getByTestId('line-note-field').props.value).toBe(before);
        const text = pickOf([`${before}knee ${seed} `, 'left side slower', '', `${before}\n350 lb felt fine`]);
        await library.fireEvent.changeText(screen.getByTestId('line-note-field'), text);
        if (what === 'note') e.note = text; else m.note = text;
        const out = pickOf(['line-button', 'line-cross', 'back']); if (out === 'back') { await wait(700); await back(); } else await T(out);
        m.behind = null; count('a note typed');
      }
      if (what === 'rest') { const sec = pickOf([60, 90, 120]); await T(`line-rest-${sec}`); m.blockOf(at.i).forEach((i) => { m.ex[i].rest = sec; m.ex[i].ownRest = undefined; }); }
      if (what === 'change-set') {
        const others = m.doneIn(m.blockOf(at.i)).filter((o) => o.i !== at.i || o.s !== at.s);
        await T('line-change-set'); count(m.rest ? 'Change set over a rest' : m.hold ? 'Change set over a hold' : 'Change set');
        if (others.length === 1 && others[0].i === at.i) { m.pick(others[0]); await second(); } else m.behind = 'sets';
      }
      if (what === 'add-set') {
        const last = e.sets.at(-1); e.skipped = false;
        const { done: isDone } = e.sets[at.s];
        await T('line-add-set');
        e.sets.push({ uid: uid += 1, w: last.w, r: (last.done && last.started) || last.r || 10, done: false, order: 0, zero: last.zero, from: last.from, round: last.round === undefined ? undefined : last.round + 1, started: 0, z: last.z.includes('weight') ? ['weight'] : [] });
        m.went = null; if (isDone) m.pick({ i: at.i, s: e.sets.length - 1 }); else m.behind = null;
        count(last.done && last.started && last.started !== last.r ? 'Add set after a hold cut short' : 'Add set');
      }
      if (what === 'remove-set') {
        const set = e.sets[at.s]; const was = asked().length;
        await T('line-remove-set');
        if (set.done) {
          expect(asked().length).toBe(was + 1);
          if (chance(0.4)) { await answer('Keep'); trail.push('  keep'); return; }
          await answer('Remove'); const l = m.last(); if (l.i === at.i && l.s === at.s) m.rest = null;
          count('a done set removed');
        }
        m.hold = null;
        e.sets.forEach((s, k) => { if (k > at.s && s.round) s.round -= 1; if (s.from === set.uid) s.from = null; });
        const under = m.under(); const front = m.cursor(); m.went = null;
        const underUid = under ? m.uidAt(under) : null;
        e.sets.splice(at.s, 1);
        if (front && at.s >= e.sets.length) { // no set in its place: as after "Done"
          m.picked = under; count(under ? 'the LAST set, over a picked one, removed' : 'the last set, picked, removed'); m.expectUnder = underUid;
        } else if (front && under) { // the picked one goes on being the one it was; when it stands in this place it is in front itself
          const s = m.ex[under.i].sets.findIndex((one) => one.uid === underUid);
          m.picked = { ...front, under: under.i === front.i && s === front.s ? null : { ...under, s } };
          count('a set over a picked one removed');
        }
        m.behind = null;
      }
      if (what === 'skip') { await T('line-skip'); e.skipped = true; m.went = null; m.pick(null); count('Skip'); }
      if (what === 'swap') {
        const some = e.sets.some((s) => s.done); world.catalog = NEW.map((one) => ({ ...one, muscle: exerciseById(e.id)?.muscle ?? 'back' })); await T('line-swap'); m.behind = null;
        if (some) { if (chance(0.3)) { await answer('Keep exercise'); return; } await answer('Choose replacement'); }
        await swapNow(at.i);
      }
      if (what === 'remove') {
        const some = e.sets.some((s) => s.done); await T('line-remove');
        if (some) { if (chance(0.5)) { await answer('Keep'); return; } await answer('Remove'); }
        m.went = null; m.ex.splice(at.i, 1); lone(); m.pick(null); count('an exercise removed');
      }
      if (what === 'finish') { await T('line-finish'); if (m.last()) m.finish(); }
      return;
    }
    if (now === 'sets') {
      const rowsHere = screen.queryAllByTestId(/^line-set-\d+-\d+$/).map((one) => one.props.testID);
      const what = pickOf(['cross', 'back', 'wait', ...Array(rowsHere.length ? 7 : 0).fill('row'), ...(chance(0.05) ? ['close', 'close'] : [])]); trail.push(`sets:${what}`);
      const up = () => { if (m.behind === 'sets') m.behind = null; m.listSets = null; };
      if (what === 'cross') { await T('line-cross'); up(); }
      if (what === 'back') { await wait(700); await back(); up(); }
      if (what === 'wait') await wait(Math.floor(r() * 40_000));
      if (what === 'close') await close();
      if (what === 'row') { const id = pickOf(rowsHere); trail.push(`  ${id}`); await T(id); const [, i, s] = /(\d+)-(\d+)$/.exec(id); const row = { i: Number(i), s: Number(s) }; const wasDone = m.isDone(row); m.pick(row); count(wasDone ? 'a row of a done set' : 'a row of a set to do'); if (wasDone) await second(); }
      return;
    }
    if (now === 'list') {
      const entries = screen.queryAllByTestId(/^line-entry-\d+$/).map((one) => one.props.testID);
      const what = pickOf([...(m.behind ? ['cross', 'back'] : []), ...Array(entries.length ? 6 : 0).fill('entry'), ...(fresh.length && chance(0.4) || !entries.length ? ['add'] : []), ...(screen.queryByTestId('line-order') ? ['order'] : [])]); trail.push(`list:${what}`);
      if (what === 'cross') { await T('line-cross'); m.behind = null; }
      if (what === 'back') { await wait(700); await back(); m.behind = null; }
      if (what === 'add') { await T('line-button'); const c = fresh.shift(); await choose(c.name); m.went = null; m.ex.push({ id: c.id, name: c.name, body: false, timed: false, last: [], rest: 60, ownRest: undefined, group: null, away: false, skipped: false, mine: true, sets: [newSet(0, 10), newSet(0, 10), newSet(0, 10)] }); count('an exercise added'); }
      if (what === 'order') {
        await T('line-order');
        const arrows = screen.queryAllByTestId(/^line-(up|down)-\d+$/).filter((one) => !one.props.accessibilityState.disabled).map((one) => one.props.testID);
        if (arrows.length) {
          const id = pickOf(arrows); trail.push(`  ${id}`); await T(id); m.went = null;
          const [, dir, n] = /(up|down)-(\d+)$/.exec(id); const d = dir === 'up' ? -1 : 1;
          const blocks = m.blocks(); const b = blocks.findIndex((one) => one.includes(Number(n)));
          const parts = blocks[b].filter((i) => !m.ex[i].away); const together = parts.filter((i) => !m.ex[i].skipped);
          const entry = together.length < 2 || !together.includes(Number(n)) ? [Number(n)] : together;
          const from = d < 0 ? entry[0] : entry.at(-1); const beside = parts[parts.indexOf(from) + d];
          if (beside === undefined) { const list = [...blocks]; [list[b], list[b + d]] = [list[b + d], list[b]]; m.ex = list.flat().map((i) => m.ex[i]); } else { [m.ex[from], m.ex[beside]] = [m.ex[beside], m.ex[from]]; }
          count('moved');
        }
        await T('line-button');
      }
      if (what === 'entry') {
        const id = pickOf(SWAPS ? entries.flatMap((one) => (m.ex[Number(/\d+$/.exec(one)[0])].away ? [one, one, one, one] : [one])) : entries); const i = Number(/\d+$/.exec(id)[0]); trail.push(`  ${id}`);
        const block = m.blockOf(i); const together = block.filter((k) => !m.ex[k].away && !m.ex[k].skipped);
        const entry = together.length < 2 || !together.includes(i) ? [i] : together;
        const e = m.ex[i]; await T(id);
        if (entry.length < 2 && e.skipped && e.sets.some((s) => !s.done)) { e.skipped = false; m.went = null; m.pick({ i, s: e.sets.findIndex((s) => !s.done) }); return; }
        const next = m.next(i);
        if (next && entry.includes(next.i)) m.pick(next); else { m.listSets = entry; }
      }
      return;
    }
    if (now === 'done') {
      if (chance(0.45)) { trail.push('done:keep training'); await T('line-cross'); await answer('Keep training'); m.open = false; return; }
      await send();
    }
  };
  let sent = false; let tries = 0;
  /** What stands in `left` right now has to go out, whole, to the client's log and to the coach. */
  const equal = (left) => {
    const want = m.ex.filter((e) => e.sets.some((s) => s.done)).map((e) => [e.name, e.note ?? '', e.sets.filter((s) => s.done).map((s) => `${s.w}x${s.r}`).join(' ')]);
    const of = (p) => p.exercises.map((e) => [e.exercise_name, e.notes, e.weight_per_set.map((w, i) => `${w}x${e.reps_per_set[i]}`).join(' ')]);
    const { payload, assignment } = left;
    expect([of(payload), payload.notes ?? '']).toEqual([want, m.note]);
    expect(!!assignment).toBe(!m.own); if (assignment) expect(assignment.input.post_notes ?? '').toBe(m.coach);
    if (assignment) expect(assignment.input.completion_payload.exercises.map((e) => [e.exerciseName, '', e.sets.filter((s) => s.status === 'completed').map((s) => `${s.actual_weight_lbs}x${s.actual_reps}`).join(' ')]).filter(([, , s]) => s)).toEqual(want.map(([n, , s]) => [n, '', s]));
    return payload;
  };
  const send = async () => {
    tries += 1; const n = writes.queued.mock.calls.length; const posts = writes.mutate.mock.calls.length;
    const how = tries > 3 ? 'ok' : pickOf(['ok', 'ok', 'offline', 'full and offline', 'refused']); trail.push(`done:send ${how}`); count(`Send: ${how}`);
    if (how === 'full and offline') writes.queued.mockImplementationOnce(async () => { throw new Error('disk full'); });
    if (how !== 'ok') writes.mutate.mockImplementationOnce((_p, { onError }) => { setTimeout(() => onError(how === 'refused' ? { response: { status: 422, data: { message: 'no' } } } : new Error('Network Error')), 800); });
    if (chance(0.3)) { const own = `note ${seed} ${tries}`; await library.fireEvent.changeText(screen.getByLabelText('Add your own words'), own); if (m.own) m.note = own; else m.coach = own; count('words on the last page'); }
    await T('line-button'); await wait(how === 'ok' ? 100 : 1000);
    expect([writes.queued.mock.calls.length, writes.mutate.mock.calls.length]).toEqual([n + 1, posts + 1]); // once each
    const payload = equal(writes.queued.mock.calls.at(-1)[0]); expect(writes.mutate.mock.calls.at(-1)[0]).toEqual(payload);
    if (how === 'ok') { sent = true; return; }
    if (how === 'offline') { // the page stays, and the button sends the same once more
      expect(page()).toBe('done'); await wait(chance(0.5) ? 90_000 : 1000); const key = writes.queued.mock.calls.at(-1)[0].clientKey;
      await T('line-button'); await wait(100);
      expect([writes.queued.mock.calls.length, writes.queued.mock.calls.at(-1)[0].clientKey]).toEqual([n + 2, key]);
      expect(equal(writes.queued.mock.calls.at(-1)[0])).toEqual(payload); sent = true; count('offline, sent again, the same'); return;
    }
    m.open = false; count('back in the workout after a Send that failed'); // the numbers can be changed, and all is kept on the phone
  };
  /** A second tap of the same finger, on the page that has just opened. */
  const second = async () => {
    const f = m.front(); if (page() === 'rest' || !m.isDone(f) || !chance(0.5)) return;
    expect(!!screen.queryByTestId('line-not-done')).toBe(true); const ms = pickOf([60, 140, 300, 480]); trail.push(`  second tap ${ms}`);
    await wait(ms); await library.fireEvent.press(screen.getByTestId('line-not-done')); count('a second tap on Not done');
  };
  const goneBack = () => { m.back = m.went; m.went = null; };
  const lock = async () => {
    const ms = Math.floor(r() * 45_000); trail.push(`  away ${ms}`); await move('background'); away(ms); await move('active'); count('locked');
  };
  const close = async () => {
    trail.push('  closed and opened'); count(`closed on ${page()}${m.cursor() ? ', a picked set' : ''}`);
    for (const it of [m.rest, m.hold]) if (it && !it.over && it.ends - Date.now() < 1500) { await wait(Math.max(0, it.ends - Date.now()) + 1000); ranOut(); }
    const kept = JSON.stringify(await onThisPhone()); signal();
    await reopen(rows.map(({ body: _b, timed: _t, hist: _h, ladder: _l, lastReps: _r, ...e }) => e), m.own);
    expect(JSON.stringify(await onThisPhone())).toBe(kept);
    if (m.ex.some((e) => e.sets.some((x, k) => !x.done && x.from != null && e.last[k]))) count('closed and opened with a carried weight where last time had a set');
    if (m.ex.some((e) => e.sets.some((x) => x.z.includes('weight')))) count('closed and opened with a typed 0');
    m.picked = null; m.went = null; m.behind = null; m.listSets = null; m.ordering = false; m.rest = null; m.hold = null; m.open = false; m.had = true;
  };

  try {
    await check();
    for (let k = 0; k < STEPS && !sent; k += 1) { if (arrive && m.slow && chance(CARRY ? 0.08 : 0.3)) { await arrives(); await check(); } await step(); if (sent) break; m.settle(); await check(); count('steps'); }
    // The end: everything that is marked done goes out once, with the numbers typed last.
    if (!sent) {
      if (!m.last()) { count('walks with nothing done'); return; }
      if (!m.open) {
        if (page() === 'sets' && m.listSets) { await T('line-cross'); }
        if (page() !== 'menu') { if (['sets', 'list'].includes(page())) { if (m.behind) await T('line-cross'); } if (page() === 'list') { count('walks that end on the list'); return; } await T('line-dots'); }
        await T('line-finish');
      }
      expect(page()).toBe('done'); tries = 9; await send();
    }
    count('walks sent once, equal to the model');
  } catch (error) {
    console.log(`SEED ${seed}\nROWS ${JSON.stringify(rows)}\nMODEL ${JSON.stringify(m.view())}\n${trail.map((one, i) => `${i} ${one}`).join('\n')}`);
    throw error;
  }
}

it.each(Array.from({ length: COUNT }, (_, i) => FROM + i))('walk %i', async (seed) => { await walk(seed); }, 120_000);
