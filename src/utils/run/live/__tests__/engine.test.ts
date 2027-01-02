/** LIVE-RUN: a run from the start to its end, with a stand-in for the phone and a clock that the test moves. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import type { Point } from '../count';
import { LIVE_RUN_KEY, createLiveRun, liveAnswers } from '../engine';
import type { Leave, Phone } from '../phoneTypes';
import { T0, at, straight, trembling } from '../__fixtures__/ways';

const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); };
let front: (state: string) => void;
interface StandIn extends Phone { leave: Leave; afterAsking: Leave; on: boolean; hand(points: Point[]): Promise<void> }
function phoneOf(leave: Leave = 'yes'): StandIn {
  const p: StandIn = {
    leave, afterAsking: 'yes', on: false, hand: async () => undefined,
    listen: (take) => { p.hand = take; },
    look: jest.fn(async () => p.leave),
    ask: jest.fn(async () => (p.leave = p.afterAsking)),
    openSettings: jest.fn(async () => undefined),
    begin: jest.fn(async () => (p.on = true)),
    end: jest.fn(async () => { p.on = false; }),
    isOn: async () => p.on,
    tellPaused: jest.fn(async () => undefined),
  };
  return p;
}
const now = (s: number) => jest.setSystemTime(T0 + s * 1000);
/** A run at 3 meters a second from `from` to `to`, handed over as it goes. */
async function goes(p: StandIn, from: number, to: number, x0 = from * 3) {
  now(to);
  await p.hand(straight(to - from, 3, from, x0));
}
async function started(leave: Leave = 'yes', kind = 'Outdoor Run') {
  const p = phoneOf(leave);
  const run = createLiveRun(p);
  await run.open('ann');
  await run.start(kind);
  return { p, run };
}

beforeEach(async () => {
  jest.useFakeTimers({ now: T0 });
  jest.spyOn(AppState, 'addEventListener').mockImplementation(((_: string, take: typeof front) => { front = take; return { remove: () => undefined }; }) as never);
  await AsyncStorage.clear();
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it('the clock runs at once, the miles begin with the first good point, and never as 0', async () => {
  const { p, run } = await started();
  expect(run.get()).toMatchObject({ state: 'finding', meters: null, clock: { startedAt: T0 } });
  now(8);
  await p.hand([at(8, 0, 0, 90)]);
  expect(run.get()).toMatchObject({ state: 'finding', meters: null, seconds: 8 });
  await goes(p, 10, 70);
  expect(run.get()).toMatchObject({ state: 'running', seconds: 70, pace: null, gap: null });
  expect(run.get()?.meters).toBeGreaterThan(170);
  await goes(p, 71, 600);
  expect((run.get()?.pace ?? 0) * (run.get()?.meters ?? 0)).toBeCloseTo(600);
});

it('our sentence comes before the phone is asked, and the clock starts with the answer', async () => {
  const { p, run } = await started('ask');
  expect(run.get()).toMatchObject({ state: 'asking', clock: null });
  expect(p.begin).not.toHaveBeenCalled();
  now(20);
  await run.askPhone();
  expect(run.get()).toMatchObject({ state: 'finding', clock: { startedAt: T0 + 20_000 } });
});

it('after a no the clock runs alone, and a yes in the settings is seen when the app is in front again', async () => {
  const { p, run } = await started('ask');
  p.afterAsking = 'no';
  await run.askPhone();
  expect(run.get()).toMatchObject({ state: 'refused', refusal: 'no', meters: null, clock: { startedAt: T0 } });
  expect(p.openSettings).not.toHaveBeenCalled();
  await run.askPhone();
  expect(p.openSettings).toHaveBeenCalledTimes(1);
  p.leave = 'yes';
  now(180);
  front('active');
  await settle();
  expect(run.get()).toMatchObject({ state: 'finding', refusal: null });
  await goes(p, 181, 300);
  expect(run.get()).toMatchObject({ state: 'running', gap: { why: 'unmeasured', seconds: 181 } });
});

it('a pause counts neither time nor way', async () => {
  const { p, run } = await started();
  await goes(p, 0, 300);
  run.pause();
  const before = run.get();
  expect(before).toMatchObject({ state: 'paused', seconds: 300 });
  await goes(p, 301, 400);
  run.resume();
  await settle();
  await goes(p, 401, 500);
  expect(run.get()).toMatchObject({ state: 'running', seconds: 400, gap: null });
  expect((run.get()?.meters ?? 0) - (before?.meters ?? 0)).toBeLessThan(301);
  expect((run.get()?.meters ?? 0) - (before?.meters ?? 0)).toBeGreaterThan(280);
});

it('no signal is told after half a minute, and its minutes when it is back', async () => {
  const { p, run } = await started();
  const unsubscribe = run.subscribe(() => undefined);
  await goes(p, 0, 300);
  const { meters } = run.get() ?? {};
  await jest.advanceTimersByTimeAsync(40_000);
  expect(run.get()).toMatchObject({ state: 'lost', seconds: 340, meters, pace: null });
  await goes(p, 540, 600);
  expect(run.get()).toMatchObject({ state: 'running', gap: { why: 'signal', seconds: 240 } });
  unsubscribe();
});

it('Stop: the phone stops measuring at once, both numbers stand, and what was on its way still counts', async () => {
  const { p, run } = await started();
  const unsubscribe = run.subscribe(() => undefined);
  await goes(p, 0, 290);
  now(300);
  run.stop();
  await settle();
  expect(p.on).toBe(false);
  const held = run.get()?.meters ?? 0;
  await goes(p, 291, 360);
  expect(run.get()).toMatchObject({ state: 'stopped', seconds: 300, gap: null });
  expect(run.get()?.meters).toBeGreaterThan(held);
  expect(run.get()?.meters).toBeLessThan(901);
  const stands = run.get();
  await jest.advanceTimersByTimeAsync(2 * 3_600_000);
  expect([p.on, run.get()]).toEqual([false, stands]);
  unsubscribe();
});

it('Go on after Stop: measured again; up to two minutes are joined, a longer time is told as missing', async () => {
  const { p, run } = await started();
  await goes(p, 0, 300);
  run.stop();
  await settle();
  now(360);
  run.resume();
  await settle();
  expect(p.on).toBe(true);
  await goes(p, 365, 480);
  expect(run.get()).toMatchObject({ state: 'running', seconds: 480, gap: null });
  expect(run.get()?.meters).toBeGreaterThan(1400);
  run.stop();
  await settle();
  now(900);
  run.resume();
  await settle();
  await goes(p, 905, 960);
  expect(run.get()).toMatchObject({ state: 'running', seconds: 960, gap: { why: 'unmeasured', seconds: 425 } });
  expect(run.get()?.meters).toBeLessThan(1620);
});

it('Stop and Go on at once: what the phone is told comes to it in that order', async () => {
  const { p, run } = await started();
  (p.end as jest.Mock).mockImplementation(async () => { await new Promise((done) => setTimeout(done, 50)); p.on = false; });
  await goes(p, 0, 60);
  run.stop();
  run.resume();
  await jest.advanceTimersByTimeAsync(200);
  expect(p.on).toBe(true);
});

it('a pause stays a pause when Stop is taken back', async () => {
  const { p, run } = await started();
  await goes(p, 0, 300);
  run.pause();
  run.stop();
  now(480);
  run.resume();
  expect(run.get()).toMatchObject({ state: 'paused', seconds: 300 });
  run.resume();
  await settle();
  await goes(p, 481, 600);
  expect(run.get()).toMatchObject({ state: 'running', seconds: 420, gap: null });
});

it('nobody taps Stop: after half an hour without a way it stands paused at its last step, says so, and measures no more', async () => {
  const { p, run } = await started();
  await goes(p, 0, 1680);
  const far = run.get()?.meters ?? 0;
  const home = (from: number, to: number) => { now(to); return p.hand(trembling(Array.from({ length: to - from }, (_, i) => at(from + i, 5040, 0, 20)), 8)); };
  await home(1681, 3300);
  expect(run.get()).toMatchObject({ state: 'running', rested: false, seconds: 3300 });
  await home(3301, 3700);
  const stands = run.get();
  expect([stands?.state, stands?.rested, p.on]).toEqual(['paused', true, false]);
  // The page is in front and says it.
  expect(p.tellPaused).not.toHaveBeenCalled();
  expect(Math.abs((stands?.seconds ?? 0) - 1680)).toBeLessThan(120);
  expect((stands?.meters ?? 0) - far).toBeLessThan(60);
  // Closed and opened again the next morning, it says the same.
  now(40_000);
  const again = createLiveRun(phoneOf());
  await again.open('ann');
  expect(again.get()).toMatchObject({ state: 'paused', rested: true, seconds: stands?.seconds });
  run.resume();
  await settle();
  await goes(p, 40_001, 40_100);
  expect(run.get()).toMatchObject({ state: 'running', rested: false, seconds: (stands?.seconds ?? 0) + 100, gap: null });
});

it.each([[1680, 5], [1750, 5], [1680, 20]])('the same inside a house: %i s of running, then a good point only every %i minutes', async (ran, minutes) => {
  const { p, run } = await started();
  await goes(p, 0, ran);
  front('background');
  for (let s = ran; s < ran + 9 * 3600; s += 15) {
    now(s + 15);
    if (p.on) await p.hand([at(s + 5, ran * 3 + (s % 11), 0, (s - ran) % (minutes * 60) === 285 ? 25 : 45)]);
  }
  expect([p.on, run.get()?.state, run.get()?.rested]).toEqual([false, 'paused', true]);
  // Nobody looks at the page: the phone says it once.
  expect((p.tellPaused as jest.Mock).mock.calls).toEqual([['run']]);
  expect(Math.abs((run.get()?.seconds ?? 0) - ran)).toBeLessThan(120);
  expect(run.get()?.gap).toBeNull();
});

it('a silence alone is no rest: a round without a signal, back where it began, and a slow climb under trees go on', async () => {
  const round = await started();
  await goes(round.p, 0, 290);
  now(2400);
  await round.p.hand([at(2400, 870)]);
  expect(round.run.get()).toMatchObject({ state: 'running', rested: false, seconds: 2400 });
  await goes(round.p, 2401, 2700, 870);
  expect(round.run.get()).toMatchObject({ state: 'running', seconds: 2700, gap: { why: 'signal', seconds: 2110 } });
  await round.run.end();
  const climb = await started('yes', 'Hiking');
  const from = (Date.now() - T0) / 1000;
  const hand = (s: number, x: number) => { now(from + s); return climb.p.hand([at(from + s, x)]); };
  for (let s = 1; s <= 600; s++) await hand(s, s);
  for (let s = 750; s <= 6000; s += 150) await hand(s, 600 + (s - 600) * 0.4);
  expect(climb.run.get()).toMatchObject({ state: 'running', rested: false, seconds: 6000 });
});

it('a run that never went anywhere keeps its clock: it may be a treadmill after all; with the app away the phone measures no more', async () => {
  const { p, run } = await started();
  const table = (from: number, to: number) => { now(to); return p.hand(Array.from({ length: to - from }, (_, i) => at(from + i, 0))); };
  await table(0, 2000);
  expect([run.get()?.state, p.on]).toEqual(['running', true]);
  front('background');
  await table(2001, 2010);
  expect(run.get()).toMatchObject({ rested: false, seconds: 2010, clock: { startedAt: T0, pausedMs: 0 } });
  expect(p.on).toBe(false);
});

it('a slow walk and one with rests go on', async () => {
  const { p, run } = await started('yes', 'Hiking');
  await goes(p, 0, 1200);
  for (let i = 1; i <= 4; i++) {
    const from = i * 1200;
    now(from + 1200);
    await p.hand([...straight(300, 0.5, from + 1, 3600 + i * 150), ...Array.from({ length: 890 }, (_, k) => at(from + 302 + k, 3750 + i * 150))]);
  }
  expect(run.get()).toMatchObject({ state: 'running', rested: false, seconds: 6000 });
  expect(p.on).toBe(true);
});

it('half an hour without a signal while the app is away: the phone stops looking, the clock goes on, and in front it looks again', async () => {
  const { p, run } = await started();
  await goes(p, 0, 300);
  front('background');
  now(2000);
  await p.hand([at(2000, 0, 0, 90)]);
  expect(p.on).toBe(true);
  now(2200);
  await p.hand([at(2200, 0, 0, 90)]);
  expect(p.on).toBe(false);
  now(3000);
  front('active');
  await settle();
  expect(p.on).toBe(true);
  await goes(p, 3001, 3060);
  expect(run.get()).toMatchObject({ state: 'running', seconds: 3060, gap: { why: 'unmeasured', seconds: 2701 } });
});

it('a run that was closed for long is no run that stands still', async () => {
  const first = await started();
  await goes(first.p, 0, 300);
  const p = phoneOf();
  const run = createLiveRun(p);
  now(305);
  await run.open('ann');
  await goes(p, 306, 400);
  await goes(p, 3000, 3030);
  expect(run.get()).toMatchObject({ state: 'running', rested: false });
});

it('an app that was closed goes on with the saved sum and says how long it was closed', async () => {
  const first = await started();
  await goes(first.p, 0, 300);
  const before = first.run.get()?.meters;
  now(660);
  const p = phoneOf();
  const run = createLiveRun(p);
  await run.open('ann');
  expect(run.get()).toMatchObject({ state: 'running', seconds: 660, meters: before, gap: { why: 'closed', seconds: 360 } });
  expect(p.begin).toHaveBeenCalledWith('run');
  await goes(p, 661, 700);
  expect(run.get()?.gap).toEqual({ why: 'closed', seconds: 361 });
});

it('points that come while no page is open find the saved run; without a run the phone is told to stop', async () => {
  const first = await started();
  await goes(first.p, 0, 300);
  const p = phoneOf();
  const run = createLiveRun(p);
  await goes(p, 305, 400);
  await run.open('ann');
  expect(run.get()?.meters).toBeGreaterThan(1100);
  await run.end();
  const later = phoneOf();
  createLiveRun(later);
  await goes(later, 500, 510);
  expect(later.end).toHaveBeenCalled();
});

it('no place is ever written to the phone', async () => {
  const set = jest.spyOn(AsyncStorage, 'setItem');
  const { p, run } = await started();
  await goes(p, 0, 300);
  run.stop();
  await goes(p, 301, 310);
  expect(set.mock.calls.length).toBeGreaterThan(2);
  const words = new Set(set.mock.calls.flatMap(([, text]) => text.match(/[a-zA-Z]\w*(?=":)/g) ?? []));
  expect([...words].sort()).toEqual(['clock', 'from', 'gap', 'kind', 'lastGoodAt', 'meters', 'missing', 'pausedMs', 'rested', 'startedAt', 'stoppedAt', 'sum', 'userId', 'why']);
  expect(JSON.stringify(run.get())).not.toMatch(/itude/);
});

it('a treadmill asks the phone nothing; changed to a walk it is measured, and back again', async () => {
  const { p, run } = await started('ask', 'Treadmill Run');
  expect(run.get()).toMatchObject({ state: 'running', meters: null, refusal: null });
  expect(p.look).not.toHaveBeenCalled();
  p.leave = 'yes';
  await run.changeKind('Walk');
  expect(p.begin).toHaveBeenLastCalledWith('walk');
  expect(run.get()).toMatchObject({ state: 'finding', kind: 'Walk', clock: { startedAt: T0 } });
  await run.changeKind('Outdoor Cycling');
  expect(p.begin).toHaveBeenLastCalledWith('ride');
  await run.changeKind('Treadmill Run');
  expect(p.on).toBe(false);
  expect(run.get()).toMatchObject({ state: 'running', meters: null });
});

it('end forgets everything, and another person never sees the run', async () => {
  const { p, run } = await started();
  await goes(p, 0, 60);
  await run.end();
  expect([run.get(), p.on, await AsyncStorage.getItem(LIVE_RUN_KEY)]).toEqual([null, false, null]);
  await run.start('Walk');
  const other = createLiveRun(phoneOf());
  await other.open('ben');
  expect(other.get()).toBeNull();
  expect(await AsyncStorage.getItem(LIVE_RUN_KEY)).toBeNull();
});

it('the answers for the run log: what was not measured is left open', async () => {
  const { p, run } = await started();
  await goes(p, 0, 300);
  run.stop();
  const live = run.get();
  if (!live) throw new Error('no run');
  const a = liveAnswers(live);
  expect(a).toMatchObject({ kind: 'Outdoor Run', when: 'now', seconds: 300, clock: { startedAt: T0, stoppedAt: T0 + 300_000 } });
  expect(a.meters).toBeCloseTo(live.meters ?? 0, 1);
  expect('meters' in liveAnswers({ ...live, meters: null })).toBe(false);
});
