/** Review case for #1431: after Stop the phone is still asked for its place. The first two are red at 32e664a5. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import type { Point } from '../count';
import { LIVE_RUN_KEY, createLiveRun } from '../engine';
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


it('B-1: Stop ends the use of the location: the phone was told "only while you record"', async () => {
  const { p, run } = await started();
  await goes(p, 0, 600);
  run.stop();
  await settle();
  await goes(p, 601, 660);
  expect(p.on).toBe(false);
});
it('B-1: after Stop it ends by itself, also when no point comes any more and the page is open', async () => {
  const { p, run } = await started();
  const gone = run.subscribe(() => undefined);
  await goes(p, 0, 600);
  run.stop();
  await jest.advanceTimersByTimeAsync(60 * 60_000);
  expect(p.on).toBe(false);
  gone();
});
it('sign-out in the middle of a start leaves nothing on and nothing kept', async () => {
  const p = phoneOf('yes');
  const run = createLiveRun(p);
  await run.open('ann');
  const going = run.start('Outdoor Run');
  await run.end();
  await going; await settle();
  expect(p.on).toBe(false);
  await p.hand([at(5, 0, 0)]);
  expect(run.get()).toBeNull();
  expect(await AsyncStorage.getItem(LIVE_RUN_KEY)).toBeNull();
});
it('sign-out while points and a look at the settings are on their way', async () => {
  const { p, run } = await started();
  await goes(p, 0, 60);
  front('active');
  const late = p.hand([at(61, 183, 0)]);
  await run.end(); await late; await settle();
  expect(p.on).toBe(false);
  expect(await AsyncStorage.getItem(LIVE_RUN_KEY)).toBeNull();
});
