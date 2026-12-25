/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * TimeChoice: the day a coach is on stays the day of what is picked next (fix round 1 of TIME-PICKERS-M, points 1 and 2; the
 * last part: DECISION 8062242339, done with the first page that draws it). Only the server and the phone's own picker are stand-ins.
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: object) => require('react').createElement(require('react-native').View, props) }));
jest.mock('../../../../api/schedulingApi', () => ({ ...jest.requireActual('../../../../api/schedulingApi'), schedulingApi: { getOpenSlots: jest.fn() } }));

import { schedulingApi } from '../../../../api/schedulingApi';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { TimeChoice, type TimeChoiceProps } from '../TimeChoice';

const read = schedulingApi.getOpenSlots as jest.Mock;
const jan = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).toISOString();
// A kind of 45 minutes: no open time is at 10:00, on any day.
const OPEN = [18, 19, 20].flatMap((day) => [jan(day, 9), jan(day, 9, 45), jan(day, 10, 30)]);
let open: string[] | Promise<string[]> = OPEN;
const onChange = jest.fn();
let client: QueryClient;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 13, 9, 41) });
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
  jest.spyOn(HapticService, 'selection').mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  open = OPEN;
  read.mockImplementation(async () => ({ timezone: 'America/New_York', slots: (await open).map((start_at) => ({ start_at, end_at: start_at })) }));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
function Page({ value: at = null, ...props }: Partial<TimeChoiceProps>) {
  const [value, set] = useState<string | null>(at);
  return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 45 }} value={value} onChange={(start) => { onChange(start); set(start); }} {...props} />;
}
async function mount(props: Partial<TimeChoiceProps>) {
  const page = (next: Partial<TimeChoiceProps>) => <QueryClientProvider client={client}><Page {...next} /></QueryClientProvider>;
  const r = await render(page(props));
  await wait();
  const radios = (state: 'checked' | 'disabled') => r.queryAllByRole('radio').filter((n) => n.props.accessibilityState[state]).map((n) => within(n).getByText(/./).props.children);
  return {
    again: async (next: Partial<TimeChoiceProps>) => { await r.rerender(page(next)); await wait(); },
    dim: () => radios('disabled'),
    has: (words: string) => r.queryAllByText(words).length > 0,
    tap: (words: string) => fireEvent.press(r.getByText(words)),
    openDay: () => r.queryAllByRole('tab').filter((n) => n.props.accessibilityState.selected).map((n) => within(n).getByText(/./).props.children),
    chosen: () => radios('checked'),
    wheels: () => r.queryByTestId('time-wheels')?.props as { mode: string; value: Date; onValueChange: (e: object, d: Date) => void },
  };
}

it('a time is suggested on Monday, the coach opens Tuesday, 10:00 is not listed: "Pick any other time" starts on Tuesday', async () => {
  const { tap, wheels, openDay } = await mount({ value: OPEN[0] }); // as the page that books a client opens it
  await tap('Tue 19');
  expect(openDay()).toEqual(['Tue 19']);
  await tap('Pick any other time');
  expect(wheels().value.getDate()).toBe(19);
});

it('the same to its end: Done on the day, 10:00 on the wheels, Done: the page gets Tuesday at 10:00', async () => {
  const { tap, wheels } = await mount({ value: OPEN[0] });
  await tap('Tue 19');
  await tap('Pick any other time');
  await tap('Done');
  await wait(500);
  const at = new Date(wheels().value);
  at.setHours(10, 0);
  await act(async () => wheels().onValueChange({}, at)); // the wheels turn within the day they were given
  await tap('Done');
  expect(onChange.mock.calls).toEqual([[jan(19, 10)]]);
});

it('any other time starts at the time chosen last; a tap on its own day changes nothing in that; every tap on a day is a look, not a choice', async () => {
  const { tap, wheels } = await mount({ value: OPEN[1] });
  const starts = async () => { await tap('Pick any other time'); const at = wheels().value; await wait(500); await tap('Pick any other time'); await wait(500); return at.toISOString(); };
  expect(await starts()).toBe(jan(18, 9, 45));
  for (const [word, start] of [['Tue 19', jan(19, 9)], ['Mon 18', jan(18, 9, 45)], ['Wed 20', jan(20, 9)]]) {
    await tap(word);
    expect(await starts()).toBe(start);
  }
  expect(onChange).not.toHaveBeenCalled();
  await tap('Tue 19');
  await tap('Pick any other time');
  await act(async () => wheels().onValueChange({}, new Date(2027, 0, 26, 9))); // a day that is not in the row
  await tap('Done');
  await wait(500);
  await tap('Done');
  expect([onChange.mock.calls, await starts()]).toEqual([[[jan(26, 9)]], jan(26, 9)]);
});

it.each([['a time is chosen on Monday', OPEN[0]], ['nothing is chosen', null]])('the opened day has no time left, %s: any other time starts on that day all the same', async (_name, value) => {
  const { tap, wheels, has } = await mount({ value });
  await tap('Tue 19');
  open = OPEN.filter((start) => new Date(start).getDate() !== 19);
  await wait(31_000);
  expect(has('No open times left on this day.')).toBe(true);
  await tap('Pick any other time');
  expect(wheels().value).toEqual(new Date(2027, 0, 19, 12));
});

it('a day tapped while the calendar or the wheels of another day stand closes them: they never stay behind', async () => {
  const { tap, wheels, openDay } = await mount({ value: OPEN[0] });
  for (const word of ['Tue 19', 'Wed 20']) {
    await tap('Pick any other time');
    await tap('Done');
    await wait(500);
    expect(wheels().mode).toBe('time'); // an hour and no day
    await tap(word);
    expect([wheels(), openDay()]).toEqual([undefined, [word]]);
  }
  expect(onChange).not.toHaveBeenCalled();
});

it.each<[string, Partial<TimeChoiceProps>]>([
  ['on a time that was refused and is listed no more', { taken: jan(19, 9, 45) }],
  ['the same, with the refused time still as the choice', { value: jan(19, 9, 45), taken: jan(19, 9, 45) }],
  ['on a moment that was picked with the wheels', { value: jan(19, 10) }],
])('opened anew %s: its day stands open', async (_name, props) => {
  open = OPEN.filter((start) => start !== jan(19, 9, 45));
  const { openDay, tap, wheels } = await mount(props);
  expect(openDay()).toEqual(['Tue 19']);
  await tap('Pick any other time');
  expect(wheels().value.getDate()).toBe(19);
});

it('a moment picked with the wheels on a day of the row opens that day, so it stays in sight when a later read lists it', async () => {
  const { tap, wheels, openDay, chosen } = await mount({});
  await tap('Pick any other time');
  for (let i = 0; i < 2; i++) { await act(async () => wheels().onValueChange({}, new Date(2027, 0, 20, 11))); await tap('Done'); await wait(500); }
  expect([onChange.mock.calls, openDay(), chosen()]).toEqual([[[jan(20, 11)]], ['Wed 20'], ['Wed, Jan 20, 11:00 AM']]);
  open = [...OPEN, jan(20, 11)];
  await wait(31_000);
  expect([openDay(), chosen()]).toEqual([['Wed 20'], ['11:00 AM']]);
});

describe('DECISION 8062242339', () => {
  const OTHER = 'Pick any other time';
  const [NEVER, tick] = [new Promise<string[]>(() => undefined), () => (HapticService.selection as jest.Mock).mock.calls.length];
  const offline = () => { const no = Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })); no.catch(() => undefined); return no; };

  it.each(['More times', 'Try again', OTHER, '9:00 AM'])('1: the second tap of a double tap on "%s" takes nothing and gives no tick, whatever stands under the finger by then', async (word) => {
    open = word === 'Try again' ? offline() : Array.from({ length: 14 }, (_, i) => jan(18, 8, i * 30));
    const p = await mount({ value: jan(26, 7) });
    open = Array.from({ length: 14 }, (_, i) => jan(18, 8, i * 30));
    await p.tap(word);
    await wait(150);
    const before = [onChange.mock.calls.length, tick()];
    await p.tap('9:30 AM');
    await wait(150);
    await p.tap(OTHER);
    expect([onChange.mock.calls.length, tick(), !!p.wheels()]).toEqual([...before, word === OTHER]); // open wheels do not close again
    await wait(500);
    await p.tap('9:30 AM');
    expect([onChange.mock.calls.at(-1), tick()]).toEqual([[jan(18, 9, 30)], before[1] + 1]);
  });

  it.each<[string, Partial<TimeChoiceProps>, string[] | Promise<string[]>, string]>([
    ['another kind is read, a time is chosen: at that time', { value: OPEN[0] }, NEVER, OPEN[0]],
    ['the same, refused and chosen no more: at the refused start', { taken: jan(29, 10) }, NEVER, jan(29, 10)],
    ['refused, its day is not in the row: at the refused start', { taken: jan(29, 10) }, OPEN, jan(29, 10)],
    ['the same, still held as the choice', { value: jan(29, 10), taken: jan(29, 10) }, OPEN, jan(29, 10)],
    ['refused, its day stands open: at the first time of that day', { taken: jan(19, 9, 45) }, OPEN, jan(19, 9)],
    ['the page gave a first day, nothing is open: on that day', { from: new Date(2027, 0, 25) }, [], jan(25, 12)],
    ['the same while it is read', { from: new Date(2027, 0, 25) }, NEVER, jan(25, 12)],
    ['no list, no choice, no first day: at the next full hour', {}, NEVER, jan(13, 10)],
  ])('2: where "Pick any other time" starts: %s', async (_name, props, starts, at) => {
    open = starts;
    const p = await mount(props);
    await p.tap(OTHER);
    expect(p.wheels().value.toISOString()).toBe(at);
  });

  it('2: a day was looked at, then another kind is read: the row is gone, so it starts at the chosen time', async () => {
    const p = await mount({ value: OPEN[0] });
    await p.tap('Tue 19');
    open = NEVER;
    await p.again({ kind: { id: 'kind-2', duration_minutes: 60 } });
    await p.tap(OTHER);
    expect(p.wheels().value.toISOString()).toBe(OPEN[0]);
  });

  it('3: each choice opens its day, also the one that was chosen already, so it is never out of sight', async () => {
    const p = await mount({ value: OPEN[0] });
    await p.tap('Tue 19');
    await p.tap(OTHER);
    await act(async () => p.wheels().onValueChange({}, new Date(2027, 0, 18, 9)));
    for (let i = 0; i < 2; i++) { await p.tap('Done'); await wait(500); }
    expect([onChange.mock.calls, p.openDay(), p.chosen()]).toEqual([[[OPEN[0]]], ['Mon 18'], ['9:00 AM']]);
  });

  it('3: a refused start while the list is read stands dim above it; its day opens as the list comes', async () => {
    let come: (starts: string[]) => void = () => undefined;
    open = new Promise((done) => { come = done; });
    const p = await mount({ value: jan(19, 9, 45), taken: jan(19, 9, 45) });
    expect(p.dim()).toEqual(['Tue, Jan 19, 9:45 AM']);
    await act(async () => { come(OPEN.filter((start) => start !== jan(19, 9, 45))); await jest.advanceTimersByTimeAsync(0); });
    expect([p.openDay(), p.dim(), p.chosen()]).toEqual([['Tue 19'], ['Tue, Jan 19, 9:45 AM'], []]);
  });
});
