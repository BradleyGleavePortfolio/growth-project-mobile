/** LIVE-RUN: a run from the start to its end, with a stand-in for the phone and a clock that the test moves. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import type { Point } from '../count';
import { LIVE_RUN_KEY, createLiveRun, liveAnswers } from '../engine';
import type { Leave, Phone } from '../phoneTypes';
import { T0, at, straight } from '../__fixtures__/ways';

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

it('Stop holds the two numbers; taken back, all that came since is there; a pause stays a pause', async () => {
  const { p, run } = await started();
  await goes(p, 0, 300);
  run.stop();
  const held = run.get();
  await goes(p, 301, 480);
  expect(run.get()).toMatchObject({ state: 'stopped', seconds: 300, meters: held?.meters });
  run.resume();
  expect(run.get()).toMatchObject({ state: 'running', seconds: 480, gap: null });
  expect(run.get()?.meters).toBeGreaterThan(1400);
  run.pause();
  run.stop();
  now(600);
  run.resume();
  expect(run.get()).toMatchObject({ state: 'paused', seconds: 480 });
});

it('ten minutes without an answer after Stop: the phone measures no more; what is missing then is told', async () => {
  const { p, run } = await started();
  await goes(p, 0, 300);
  run.stop();
  await goes(p, 301, 910);
  expect(p.on).toBe(false);
  now(960);
  run.resume();
  await settle();
  expect(p.on).toBe(true);
  await goes(p, 970, 1000);
  expect(run.get()).toMatchObject({ state: 'running', gap: { why: 'unmeasured', seconds: 60 } });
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
  expect([...words].sort()).toEqual(['atStop', 'clock', 'from', 'gap', 'kind', 'lastGoodAt', 'meters', 'missing', 'pausedMs', 'startedAt', 'stoppedAt', 'sum', 'userId', 'why']);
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
