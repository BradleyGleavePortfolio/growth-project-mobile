/**
 * LIVE-RUN-PAGES: a run that moves by itself, for the tests of the pages and for their pictures. It keeps the shape of
 * utils/run/live/types and asks no phone for anything: 9:01 a mile, from `findSeconds` after the start on.
 */
import { clockSeconds, goesOn, paused } from '../utils/run/runAnswers';
import { isMeasured } from '../utils/run/live/measured';
import type { GapReason, LiveRun, LiveRunEngine, Refusal } from '../utils/run/live/types';

const SPEED = 1609.344 / 541;
const HALF_MILE = 804.672;

export function standInRun() {
  const world = { phone: 'ask' as 'ask' | 'yes' | Refusal, answer: 'yes' as 'yes' | Refusal, findSeconds: 20, lost: false };
  let run: LiveRun | null = null;
  let frozen: LiveRun | null = null;
  let [found, find, last, gapSeconds] = [false, 0, 0, 0];
  let why: GapReason = 'signal';
  let lostFor = 0;
  const listeners = new Set<() => void>();
  let timer: ReturnType<typeof setInterval> | undefined;

  const measures = () => !!run && isMeasured(run.kind) && world.phone === 'yes';
  function step() {
    if (!run?.clock || frozen) return;
    const now = Date.now();
    let dt = run.clock.pausedAt ? 0 : Math.max(0, (now - last) / 1000);
    last = now;
    let meters = run.meters;
    if (measures()) {
      if (!found) {
        find += dt;
        dt = Math.max(0, find - world.findSeconds);
        found = find >= world.findSeconds;
        if (found && world.findSeconds >= 60) { gapSeconds += world.findSeconds; why = 'finding'; }
      }
      if (found && world.lost) lostFor += dt;
      else if (found) {
        if (lostFor >= 30) { gapSeconds += lostFor; why = 'signal'; }
        lostFor = 0;
        meters = (meters ?? 0) + dt * SPEED;
      }
    }
    const refusal = isMeasured(run.kind) && world.phone !== 'yes' && world.phone !== 'ask' ? world.phone : null;
    const state = isMeasured(run.kind) && world.phone === 'ask' ? 'asking' : run.clock.pausedAt ? 'paused' : refusal ? 'refused' : !isMeasured(run.kind) ? 'running' : !found ? 'finding' : world.lost && lostFor >= 20 ? 'lost' : 'running';
    const seconds = clockSeconds(run.clock, now);
    const gap = gapSeconds >= 30 ? { seconds: Math.round(gapSeconds), why } : null;
    run = {
      ...run, state, refusal, seconds, meters, gap, since: state === run.state ? run.since : now, lastGoodAt: state === 'running' && meters !== null ? now : run.lastGoodAt,
      pace: meters !== null && meters >= HALF_MILE && !gap && state !== 'lost' ? seconds / meters : null,
    };
  }
  const tell = () => { step(); listeners.forEach((one) => one()); };
  const begin = (kind: string, clock: LiveRun['clock'], state: LiveRun['state']) => {
    run = { state, kind, clock, seconds: 0, meters: null, pace: null, lastGoodAt: null, gap: null, refusal: null, rested: false, since: Date.now() };
    [found, find, last, gapSeconds, lostFor, frozen] = [false, 0, Date.now(), 0, 0, null];
  };
  const clockNow = () => ({ startedAt: Date.now(), pausedMs: 0 });

  const engine: LiveRunEngine = {
    open: async () => undefined,
    get: () => frozen ?? run,
    subscribe(listener) {
      listeners.add(listener);
      timer ??= setInterval(tell, 1000);
      return () => { listeners.delete(listener); if (!listeners.size && timer) { clearInterval(timer); timer = undefined; } };
    },
    async start(kind) {
      if (run) return;
      const asks = isMeasured(kind) && world.phone === 'ask';
      begin(kind, asks ? null : clockNow(), asks ? 'asking' : 'running');
      tell();
    },
    async askPhone() {
      world.phone = world.answer;
      if (run && !run.clock) begin(run.kind, clockNow(), 'running');
      tell();
    },
    pause() { step(); if (run?.clock) run = { ...run, clock: paused(run.clock) }; tell(); },
    resume() {
      if (frozen) {
        // As the counting part does: nothing was measured behind the question; up to two minutes are joined, a longer time is missing.
        const silent = (Date.now() - last) / 1000;
        if (run?.clock && !run.clock.pausedAt && silent > 120) { gapSeconds += silent; why = 'unmeasured'; last = Date.now(); }
        frozen = null;
      } else {
        step();
        if (run?.clock) run = { ...run, clock: goesOn(run.clock), rested: false };
      }
      tell();
    },
    stop() { step(); if (run) frozen = { ...run, state: 'stopped', since: Date.now() }; tell(); },
    async changeKind(kind) {
      step();
      if (run) {
        if (!isMeasured(run.kind) && isMeasured(kind)) { gapSeconds += run.seconds; why = 'unmeasured'; }
        run = { ...run, kind };
      }
      tell();
    },
    async end() { [run, frozen] = [null, null]; tell(); },
  };
  return {
    engine, world, tell,
    /** Half an hour in one place: it paused itself. */
    rest() { step(); if (run?.clock) run = { ...run, clock: paused(run.clock), rested: true }; tell(); },
    /** The phone closes the app for so long: the clock goes on, nothing is measured. */
    close(seconds: number) { step(); last += seconds * 1000; gapSeconds += seconds; why = 'closed'; },
  };
}
