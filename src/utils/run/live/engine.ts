/**
 * LIVE-RUN: one run that is measured while it goes on. It takes the points of the phone, keeps the sum, and tells the pages
 * where the run stands. The clock counts nothing (runAnswers.clockSeconds), so it is right whatever the phone did meanwhile;
 * the distance is right up to the last saved sum. At every delivery the sum is written down, never a place.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { logger } from '../../logger';
import { clockSeconds, goesOn, paused, type RunAnswers, type RunClock } from '../runAnswers';
import { runKind } from '../runLog';
import { JOINED_MS, QUIET_MS, add, begin, metersBetween, sumOf, until, type Count, type Point, type Sum } from './count';
import { fastestOf, isMeasured } from './measured';
import type { Leave, Phone } from './phoneTypes';
import type { LiveRun, LiveRunEngine, LiveState, Refusal } from './types';

/** Swept at sign-out (services/authActions.ts). */
export const LIVE_RUN_PREFIX = 'live_run:';
export const LIVE_RUN_KEY = `${LIVE_RUN_PREFIX}now`;
/** The pause never ends: so long the phone goes on measuring. */
const REST_MS = 10 * 60_000;
/** Nobody taps Stop: so long without a way, or without one good point, and the run comes to rest. */
const IDLE_MS = 30 * 60_000;
/** Less than this in two minutes is no way: a phone that lies still gains a few meters now and then. */
const WAY_M = 40;
const WAY_MS = 120_000;
/** Half a mile. Before it a pace jumps. */
const PACE_FROM = 804;

interface Run {
  userId: string;
  kind: string;
  clock: RunClock | null;
  count: Count;
  leave: Leave;
  /** The phone is measuring, as far as we asked it to. */
  on: boolean;
  /** Points are awaited since; a silence counts from here. */
  awaited: number;
  way: Way;
  /** It paused itself, as nobody went anywhere. */
  rested: boolean;
}
/**
 * `made`: somebody went on, up to `at`; `last` is that place, in memory alone, and `missing` and `gap` are what was told by then.
 * `grew`: the last meters came then. What has come since `looked` is the sum less `meters`. `stood`: so long nobody went on.
 */
interface Way extends Pick<Count, 'meters' | 'missing' | 'gap' | 'last'> { made: boolean; at: number; grew: number; looked: number; stood: number }
interface Saved { userId: string; kind: string; clock: RunClock; sum: Sum; rested?: boolean }

const wayFrom = (at: number, { meters, missing, gap, last }: Count, made = false): Way => ({ made, at, grew: at, looked: at, stood: 0, meters, missing, gap, last });
/**
 * The way after one more point. A silence that is told begins it anew, as nobody knows what was in it, unless it ends in the place
 * where the way did: inside a house a good point comes only now and then. Even so one silence is no proof, and counts for `REST_MS`.
 */
function wayOn(way: Way, before: Count, count: Count): Way {
  const at = count.lastGoodAt ?? way.at;
  const silent = Math.max(0, at - Math.max(before.lastGoodAt ?? 0, way.looked));
  const counted = Math.min(silent, REST_MS);
  const grew = count.meters > before.meters ? at : way.grew;
  const looks = at - way.looked >= WAY_MS;
  const { missing, gap, last } = before;
  const next: Way = {
    ...way, grew, stood: way.stood + counted,
    ...(looks && count.meters - way.meters >= WAY_M ? { made: true, at: grew, stood: at - grew - silent + counted, missing, gap, last } : {}),
    ...(looks ? { looked: at, meters: count.meters } : {}),
  };
  const same = next.last && count.last && metersBetween(next.last, count.last) < 2 * WAY_M;
  return count.missing > before.missing && !same ? wayFrom(at, count, next.made) : next;
}
/** The phone sees well and nobody has gone anywhere for long. */
const still = ({ way }: Run): boolean => way.stood > IDLE_MS;

const nounOf = (kind: string): string => runKind(kind)?.noun ?? 'run';

export function createLiveRun(phone: Phone): LiveRunEngine {
  let run: Run | null = null;
  let owner: string | null = null;
  let watching = false;
  /** No page is in front: who looks at one is never told that the phone gave up. */
  let away = true;
  let shown: LiveRun | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const listeners = new Set<() => void>();

  // ---- What the pages see ----
  function stateOf(r: Run, now: number): LiveState {
    if (r.clock?.stoppedAt) return 'stopped';
    if (r.clock?.pausedAt) return 'paused';
    if (isMeasured(r.kind) && r.leave === 'ask') return 'asking';
    if (!isMeasured(r.kind)) return 'running';
    if (r.leave !== 'yes') return 'refused';
    if (r.count.lastGoodAt === null) return 'finding';
    return now - Math.max(r.count.lastGoodAt, r.awaited) > QUIET_MS ? 'lost' : 'running';
  }
  function view(r: Run, now: number): LiveRun {
    const state = stateOf(r, now);
    const rests = r.clock?.pausedAt ?? r.clock?.stoppedAt;
    const { count } = r;
    // A silence that will be told in any case is told while it lasts; any other may still end well.
    const sure = rests ?? (count.why === 'closed' || count.why === 'unmeasured' ? now : count.from);
    const sum = until(count, sure);
    const seconds = r.clock ? clockSeconds(r.clock, now) : 0;
    const meters = isMeasured(r.kind) && sum.lastGoodAt !== null ? sum.meters : null;
    const gap = meters !== null && sum.gap && sum.missing * 1000 >= QUIET_MS ? { seconds: Math.round(sum.missing), why: sum.gap } : null;
    const refusal: Refusal | null = isMeasured(r.kind) && r.leave !== 'yes' && r.leave !== 'ask' ? r.leave : null;
    const pace = meters !== null && meters >= PACE_FROM && !gap && !refusal && state !== 'lost' ? seconds / meters : null;
    return { state, kind: r.kind, clock: r.clock, seconds, meters, pace, lastGoodAt: sum.lastGoodAt, gap, refusal, rested: r.rested, since: shown?.state === state ? shown.since : now };
  }
  function show(now = Date.now()): void {
    const next = run && view(run, now);
    const same = next && shown && (Object.keys(next) as Array<keyof LiveRun>).every((key) => (key === 'gap' ? JSON.stringify(next.gap) === JSON.stringify(shown?.gap) : next[key] === shown?.[key]));
    if (!same && next !== shown) {
      shown = next;
      listeners.forEach((one) => one());
    }
    const ticks = listeners.size > 0 && !!run?.clock && (run.on || (!run.clock.stoppedAt && !run.clock.pausedAt));
    if (ticks && !timer) timer = setInterval(() => { void rest(); show(); }, 1000);
    if (!ticks && timer) { clearInterval(timer); timer = null; }
  }

  // ---- What is written down: one after the other, always what is true at that moment ----
  let writing: Promise<void> = Promise.resolve();
  function keep(): Promise<void> {
    writing = writing.then(async () => {
      if (!run) return AsyncStorage.removeItem(LIVE_RUN_KEY);
      const { userId, kind, clock, count, rested } = run;
      if (!clock) return undefined;
      const saved: Saved = { userId, kind, clock, sum: sumOf(count), rested };
      return AsyncStorage.setItem(LIVE_RUN_KEY, JSON.stringify(saved));
    }).catch(() => logger.warn('liveRun', 'the sum was not kept'));
    return writing;
  }
  const changed = (): Promise<void> => { show(); return keep(); };

  async function read(): Promise<Saved | null> {
    try {
      await writing;
      const saved = JSON.parse((await AsyncStorage.getItem(LIVE_RUN_KEY)) ?? 'null') as Saved | null;
      return saved && typeof saved.kind === 'string' && saved.clock?.startedAt && saved.sum ? saved : null;
    } catch {
      return null;
    }
  }
  let reading: Promise<void> | null = null;
  /** The run this phone kept: what came since its last sum is missing, as the app was closed. */
  function takeUp(): Promise<void> {
    reading ??= read().then((saved) => {
      if (!saved || run) return;
      const back = (sum: Sum): Count => begin(sum.from, sum.why === 'unmeasured' || sum.lastGoodAt === null ? sum.why : 'closed', sum);
      run = { userId: saved.userId, kind: saved.kind, clock: saved.clock, count: back(saved.sum), leave: 'yes', on: true, awaited: Date.now(), way: wayFrom(Date.now(), back(saved.sum)), rested: !!saved.rested };
    }).finally(() => { reading = null; });
    return reading;
  }

  // ---- The phone on and off ----
  /** One after the other: a Stop and a Go on right after it reach the phone in that order. */
  let turning: Promise<unknown> = Promise.resolve();
  function turn<T>(job: () => Promise<T>): Promise<T> {
    const next = turning.then(job);
    turning = next;
    return next;
  }
  const wanted = (r: Run): boolean => isMeasured(r.kind) && r.leave === 'yes' && !resting(r);
  /** Measures when it should and does not: after a start, a yes, another kind, and when the app is in front again. */
  async function measure(): Promise<void> {
    const r = run;
    if (!r?.clock) return;
    if (!wanted(r)) {
      await off(r);
    } else if (!r.on || !(await phone.isOn())) {
      r.on = true;
      r.awaited = Date.now();
      r.way = wayFrom(r.awaited, r.count);
      const began = await turn(() => phone.begin(nounOf(r.kind)));
      if (run !== r) { if (!run) await phone.end(); return; }
      if (!began) { r.leave = 'missing'; r.on = false; r.count = unmeasured(r.count); } else if (!wanted(r)) await off(r);
    }
    await changed();
  }
  const unmeasured = (count: Count): Count => begin(count.from, 'unmeasured', count);
  async function off(r: Run): Promise<void> {
    if (!r.on) return;
    r.on = false;
    // After Stop the last place stays in memory: a Stop that is taken back at once is joined to it.
    if (!r.clock?.stoppedAt) r.count = unmeasured(r.count);
    await turn(() => phone.end());
  }
  /** "Only while you record": after Stop the location is off at once; in a pause, or with nobody there, after a while. */
  const resting = (r: Run, now = Date.now()): boolean =>
    !!r.clock?.stoppedAt || now - (r.clock?.pausedAt ?? Infinity) > REST_MS || (away && (still(r) || now - Math.max(r.count.lastGoodAt ?? 0, r.awaited) > IDLE_MS));
  async function rest(): Promise<void> {
    const r = run;
    if (!r?.on || !r.clock) return;
    // The run ended where its way did. Without a way at all, or without a good point, nobody knows, and the clock goes on.
    if (!r.clock.pausedAt && !r.clock.stoppedAt && r.way.made && still(r)) {
      r.clock = paused(r.clock, r.way.at);
      r.count = { ...r.count, missing: r.way.missing, gap: r.way.gap };
      r.rested = true;
      if (away) void phone.tellPaused(nounOf(r.kind));
    }
    if (resting(r)) await measure();
  }

  async function onPoints(points: Point[]): Promise<void> {
    if (!run) await takeUp();
    const r = run;
    // A run that was ended while the app was away: the phone is told once more.
    if (!r) return phone.end();
    const fastest = fastestOf(r.kind);
    // The phone was told to stop and goes on: it is told once more. What it saw before Stop still counts.
    if (!r.on) await turn(() => phone.end());
    if (run !== r || !r.clock || fastest === null || (!r.on && !r.clock.stoppedAt)) return undefined;
    const last = Math.min(r.clock.pausedAt ?? Infinity, r.clock.stoppedAt ?? Infinity);
    for (const p of [...points].sort((a, b) => a.at - b.at)) {
      if (p.at > last) continue;
      const before = r.count;
      r.count = add(before, p, fastest);
      r.way = wayOn(r.way, before, r.count);
    }
    await rest();
    return changed();
  }

  /** The phone's word on what is allowed, and what follows from it. */
  async function allowed(leave: Leave): Promise<void> {
    if (!run) return;
    if (run.leave !== leave && run.leave === 'yes' && run.on) await off(run);
    if (!run) return;
    run.leave = leave;
    if (leave !== 'ask') startClock(run);
    await measure();
    show();
  }
  function startClock(r: Run): void {
    if (r.clock) return;
    const now = Date.now();
    r.clock = { startedAt: now, pausedMs: 0 };
    r.count = begin(now, isMeasured(r.kind) && r.leave === 'yes' ? 'finding' : 'unmeasured');
  }
  /** The app is in front: a yes or a no may have been given in the settings, and the system may have ended the measuring. */
  async function inFront(): Promise<void> {
    if (!run?.clock || !isMeasured(run.kind) || run.leave === 'ask') return show();
    if (!run.on) run.awaited = Date.now();
    const leave = await phone.look();
    return allowed(leave === 'ask' ? 'no' : leave);
  }

  phone.listen(onPoints);

  async function end(): Promise<void> {
    await reading;
    run = null;
    await changed();
    await phone.end();
  }
  async function start(kind: string): Promise<void> {
    if (!owner || run?.clock) return;
    const r: Run = { userId: owner, kind, clock: null, count: begin(0, 'finding'), leave: 'ask', on: false, awaited: 0, way: wayFrom(0, begin(0, 'finding')), rested: false };
    run = r;
    const leave = isMeasured(kind) ? await phone.look() : 'yes';
    if (run === r) await allowed(leave);
  }

  return {
    start,
    end,
    get: () => shown,
    subscribe(listener) {
      listeners.add(listener);
      show();
      return () => { listeners.delete(listener); show(); };
    },
    async open(userId) {
      if (!watching) AppState.addEventListener('change', (state) => { away = state === 'background'; if (state === 'active') void inFront(); });
      watching = true;
      away = false;
      if (!run) await takeUp();
      if (run && run.userId !== userId) await end();
      owner = userId;
      return inFront();
    },
    async askPhone() {
      const r = run;
      if (!r) return;
      const before = r.leave;
      const leave = await phone.ask();
      if (run !== r) return;
      await allowed(leave);
      // The phone did not put its question any more: only its settings can change that.
      if (before !== 'ask' && leave !== 'yes' && leave !== 'missing') await phone.openSettings();
    },
    pause() {
      if (!run?.clock || run.clock.pausedAt || run.clock.stoppedAt) return;
      run.clock = paused(run.clock);
      void changed();
    },
    resume() {
      if (!run?.clock) return;
      const { clock } = run;
      if (clock.stoppedAt) {
        run.clock = { ...clock, stoppedAt: undefined };
        // Nobody measured meanwhile: a short while is joined by a straight line, a longer one is told.
        if (!clock.pausedAt && run.count.last && Date.now() - run.count.from > JOINED_MS) run.count = unmeasured(run.count);
      } else if (clock.pausedAt) {
        const now = Date.now();
        run.clock = goesOn(clock, now);
        run.count = begin(now, run.on ? 'signal' : 'unmeasured', until(run.count, clock.pausedAt));
        run.awaited = now;
        run.way = wayFrom(now, run.count);
        run.rested = false;
      }
      show();
      void measure();
    },
    stop() {
      if (!run?.clock || run.clock.stoppedAt) return;
      run.clock = { ...run.clock, stoppedAt: Date.now() };
      void changed();
      void measure();
    },
    async changeKind(kind) {
      if (!run || run.kind === kind) return;
      const r = run;
      const was = isMeasured(r.kind);
      // Begun once more, the standing notice says the new word.
      if (was && isMeasured(kind) && nounOf(kind) !== nounOf(r.kind)) r.on = false;
      r.kind = kind;
      if (!r.clock) return start(kind);
      if (!was && isMeasured(kind)) {
        const leave = await phone.look();
        if (run !== r) return;
        r.leave = leave;
      }
      await measure();
      await changed();
    },
  };
}
/** The run as the answers of the run log: what was not measured stays open, so that it is asked. */
export const liveAnswers = ({ kind, clock, seconds, meters }: LiveRun): RunAnswers => ({
  kind, when: 'now', ...(clock ? { clock } : {}), ...(clock?.stoppedAt ? { seconds } : {}), ...(meters ? { meters: Math.round(meters * 100) / 100 } : {}),
});
