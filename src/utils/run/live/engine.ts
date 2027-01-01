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
import { QUIET_MS, add, begin, sumOf, until, type Count, type Point, type Sum } from './count';
import { fastestOf, isMeasured } from './measured';
import type { Leave, Phone } from './phoneTypes';
import type { LiveRun, LiveRunEngine, LiveState, Refusal } from './types';

/** Swept at sign-out (services/authActions.ts). */
export const LIVE_RUN_PREFIX = 'live_run:';
export const LIVE_RUN_KEY = `${LIVE_RUN_PREFIX}now`;
/** Nobody answers after Stop, or the pause never ends: so long the phone goes on measuring. */
const REST_MS = 10 * 60_000;
/** Half a mile. Before it a pace jumps. */
const PACE_FROM = 804;

interface Run {
  userId: string;
  kind: string;
  clock: RunClock | null;
  count: Count;
  /** The sum as it was at Stop, while the run goes on behind it. */
  atStop: Count | null;
  leave: Leave;
  /** The phone is measuring, as far as we asked it to. */
  on: boolean;
  /** Points are awaited since; a silence counts from here. */
  awaited: number;
}
interface Saved { userId: string; kind: string; clock: RunClock; sum: Sum; atStop: Sum | null }

const nounOf = (kind: string): string => runKind(kind)?.noun ?? 'run';

export function createLiveRun(phone: Phone): LiveRunEngine {
  let run: Run | null = null;
  let owner: string | null = null;
  let watching = false;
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
    const count = r.atStop ?? r.count;
    // A silence that will be told in any case is told while it lasts; any other may still end well.
    const sure = rests ?? (count.why === 'closed' || count.why === 'unmeasured' ? now : count.from);
    const sum = until(count, sure);
    const seconds = r.clock ? clockSeconds(r.clock, now) : 0;
    const meters = isMeasured(r.kind) && sum.lastGoodAt !== null ? sum.meters : null;
    const gap = meters !== null && sum.gap && sum.missing * 1000 >= QUIET_MS ? { seconds: Math.round(sum.missing), why: sum.gap } : null;
    const refusal: Refusal | null = isMeasured(r.kind) && r.leave !== 'yes' && r.leave !== 'ask' ? r.leave : null;
    const pace = meters !== null && meters >= PACE_FROM && !gap && !refusal && state !== 'lost' ? seconds / meters : null;
    return { state, kind: r.kind, clock: r.clock, seconds, meters, pace, lastGoodAt: sum.lastGoodAt, gap, refusal, since: shown?.state === state ? shown.since : now };
  }
  function show(now = Date.now()): void {
    const next = run && view(run, now);
    const same = next && shown && (Object.keys(next) as Array<keyof LiveRun>).every((key) => (key === 'gap' ? JSON.stringify(next.gap) === JSON.stringify(shown?.gap) : next[key] === shown?.[key]));
    if (!same && next !== shown) {
      shown = next;
      listeners.forEach((one) => one());
    }
    const ticks = listeners.size > 0 && !!run?.clock && !run.clock.stoppedAt && !run.clock.pausedAt;
    if (ticks && !timer) timer = setInterval(() => { void rest(); show(); }, 1000);
    if (!ticks && timer) { clearInterval(timer); timer = null; }
  }

  // ---- What is written down: one after the other, always what is true at that moment ----
  let writing: Promise<void> = Promise.resolve();
  function keep(): Promise<void> {
    writing = writing.then(async () => {
      if (!run) return AsyncStorage.removeItem(LIVE_RUN_KEY);
      const { userId, kind, clock, count, atStop } = run;
      if (!clock) return undefined;
      const saved: Saved = { userId, kind, clock, sum: sumOf(count), atStop: atStop && sumOf(atStop) };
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
      run = { userId: saved.userId, kind: saved.kind, clock: saved.clock, count: back(saved.sum), atStop: saved.atStop && back(saved.atStop), leave: 'yes', on: true, awaited: Date.now() };
    }).finally(() => { reading = null; });
    return reading;
  }

  // ---- The phone on and off ----
  /** Measures when it should and does not: after a start, a yes, another kind, and when the app is in front again. */
  async function measure(): Promise<void> {
    const r = run;
    if (!r?.clock) return;
    const wanted = isMeasured(r.kind) && r.leave === 'yes' && !resting(r);
    if (!wanted) {
      await off(r);
    } else if (!r.on || !(await phone.isOn())) {
      r.on = true;
      r.awaited = Date.now();
      const began = await phone.begin(nounOf(r.kind));
      if (run !== r) { if (!run) await phone.end(); return; }
      if (!began) { r.leave = 'missing'; r.on = false; r.count = unmeasured(r.count); }
    }
    await changed();
  }
  const unmeasured = (count: Count): Count => begin(count.from, 'unmeasured', count);
  async function off(r: Run): Promise<void> {
    if (!r.on) return;
    r.on = false;
    r.count = unmeasured(r.count);
    await phone.end();
  }
  const resting = ({ clock }: Run, now = Date.now()): boolean => {
    const since = Math.min(clock?.stoppedAt ?? Infinity, clock?.pausedAt ?? Infinity);
    return now - since > REST_MS;
  };
  async function rest(): Promise<void> {
    if (run?.on && resting(run)) await measure();
  }

  async function onPoints(points: Point[]): Promise<void> {
    if (!run) await takeUp();
    const r = run;
    // A run that was ended while the app was away: the phone is told once more.
    if (!r) return phone.end();
    const fastest = fastestOf(r.kind);
    if (!r.clock || !r.on || fastest === null) return undefined;
    const { pausedAt, stoppedAt } = r.clock;
    for (const p of [...points].sort((a, b) => a.at - b.at)) {
      if (pausedAt && p.at > pausedAt) continue;
      if (r.atStop && stoppedAt && p.at <= stoppedAt) r.atStop = add(r.atStop, p, fastest);
      r.count = add(r.count, p, fastest);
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
    const r: Run = { userId: owner, kind, clock: null, count: begin(0, 'finding'), atStop: null, leave: 'ask', on: false, awaited: 0 };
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
      if (!watching) AppState.addEventListener('change', (state) => { if (state === 'active') void inFront(); });
      watching = true;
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
        run.atStop = null;
      } else if (clock.pausedAt) {
        const now = Date.now();
        run.clock = goesOn(clock, now);
        run.count = begin(now, run.on ? 'signal' : 'unmeasured', until(run.count, clock.pausedAt));
        run.awaited = now;
      }
      show();
      void measure();
    },
    stop() {
      if (!run?.clock || run.clock.stoppedAt) return;
      run.clock = { ...run.clock, stoppedAt: Date.now() };
      run.atStop = run.count;
      void changed();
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
