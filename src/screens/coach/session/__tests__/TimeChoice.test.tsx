/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * TIME-PICKERS-M, points 2 to 5: only the server and the phone's own picker are stand-ins; the last cases are laid out by
 * the phone's own engine (testSupport/phoneScreen.ts).
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions, Platform, ScrollView, StyleSheet, type View } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) => {
  const size = props.display === 'inline' ? { width: 310, height: 380 } : { width: 310, height: 216 };
  return require('react').createElement(require('react-native').View, { ...props, style: [props.style, size] });
} }));
jest.mock('../../../../api/schedulingApi', () => ({ ...jest.requireActual('../../../../api/schedulingApi'), schedulingApi: { getOpenSlots: jest.fn() } }));

import { schedulingApi } from '../../../../api/schedulingApi';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import * as picker from '../../../../ui/pickers/PhonePicker';
import { TimeChoice, type TimeChoiceProps } from '../TimeChoice';

jest.setTimeout(300_000);
const read = schedulingApi.getOpenSlots as jest.Mock;
const [os, NOW] = [Platform.OS, new Date(2027, 0, 13, 9, 41)]; // a Wednesday
const jan = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).toISOString();
const half = (day: number, hour: number, n: number, step = 30) => Array.from({ length: n }, (_, i) => jan(day, hour, i * step));
const FRI = half(15, 8, 11);
const OPEN = [jan(14, 13), ...FRI, jan(18, 9)];
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
let open: () => string[] | Promise<string[]>;
let answer: (starts: string[]) => void;
const slow = () => new Promise<string[]>((done) => { answer = done; });
let clients: QueryClient[] = [];
const onChange = jest.fn();
const phone = (width: number, fontScale: number) => { const size = { width, height: 667, scale: 2, fontScale }; Dimensions.set({ window: size, screen: size }); return size; };

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  phone(390, 1);
  jest.spyOn(HapticService, 'selection').mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  open = () => OPEN;
  read.mockImplementation(async () => ({ timezone: 'America/New_York', slots: (await open()).map((start_at) => ({ start_at, end_at: start_at })) }));
});
afterEach(async () => { await cleanup(); clients.forEach((c) => c.clear()); clients = []; Platform.OS = os; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
/** A page that owns the choice. */
function Page({ value: at = null, ...props }: Partial<TimeChoiceProps>) {
  const [value, set] = useState<string | null>(at);
  return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 30 }} value={value} onChange={(start) => { onChange(start); set(start); }} {...props} />;
}
async function mount(props: Partial<TimeChoiceProps> = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  const page = (next: Partial<TimeChoiceProps>) => <QueryClientProvider client={client}><Page {...next} /></QueryClientProvider>;
  const r = await render(page(props));
  await wait();
  const words = (n: Parameters<typeof within>[0]) => within(n).getByText(/./).props.children as string;
  return {
    ...r, again: async (next: Partial<TimeChoiceProps>) => { await r.rerender(page(next)); await wait(); },
    days: () => r.queryAllByRole('tab').map((n) => (n.props.accessibilityState.selected ? `[${words(n)}]` : words(n))),
    times: () => r.queryAllByRole('radio').map((n) => (n.props.accessibilityState.checked ? `[${words(n)}]` : n.props.accessibilityState.disabled ? `-${words(n)}-` : words(n))),
    tap: (words_: string) => fireEvent.press(r.getByText(words_)), has: (words_: string) => r.queryAllByText(words_).length > 0,
    turn: (to: Date) => act(async () => r.getByTestId('time-wheels').props.onValueChange({}, to)),
    wheels: () => r.queryByTestId('time-wheels')?.props as { mode: string; value: Date; minimumDate?: Date; maximumDate?: Date; onDismiss?: () => void } | undefined,
  };
}
const NINE = ['8:00 AM', '8:30 AM', '9:00 AM', '9:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM', '12:00 PM'];

describe('2: the days and the times', () => {
  it('2, 3: the days in one row, nine times and "More times"; a tap tells the page the start and sends nothing, and the client\u2019s clock stands under it', async () => {
    const r = await mount({ clientZone: 'Asia/Tokyo', clientName: 'Jordan' });
    expect([r.days(), r.times()]).toEqual([['[Tomorrow]', 'Fri 15', 'Mon 18'], ['1:00 PM']]);
    await r.tap('Fri 15');
    expect([r.days(), r.times(), r.has('More times')]).toEqual([['Tomorrow', '[Fri 15]', 'Mon 18'], NINE, true]);
    expect([onChange.mock.calls, r.queryByTestId('time-client')]).toEqual([[], null]);
    await r.tap('More times');
    await wait(500);
    await r.tap('1:00 PM');
    expect(r.has('Sat 3:00 AM for Jordan')).toBe(true);
    expect([r.times(), r.has('More times'), onChange.mock.calls]).toEqual([[...NINE, '12:30 PM', '[1:00 PM]'], false, [[jan(15, 13)]]]);
    expect(r.getAllByLabelText('Friday, January 15')).toHaveLength(2); // the day, and the group of its times
    await r.tap('Tomorrow');
    expect(r.queryByTestId('time-client')).toBeNull();
    expect(read.mock.calls).toEqual([['coach-1', { from: NOW.toISOString(), to: new Date(+NOW + 14 * 864e5).toISOString(), durationMinutes: 30, sessionTypeId: 'kind-1' }]]);
  });

  it('2: while it is read, when it could not be read and when nothing is open, any other time can be picked', async () => {
    open = slow;
    const r = await mount();
    expect([!!r.getByLabelText('Loading open times'), r.has('Pick any other time'), r.has('No open times in the next 14 days.')]).toEqual([true, true, false]);
    await r.unmount();
    open = () => Promise.reject(offline);
    const failed = await mount();
    const says = () => [failed.has('Open times could not load. Check your connection, then try again.'), failed.has('Pick any other time'), failed.has('No open times in the next 14 days.')];
    expect(says()).toEqual([true, true, false]);
    open = slow;
    await failed.tap('Try again');
    await wait();
    expect(says()).toEqual([true, true, false]);
    await act(async () => { answer([]); await jest.advanceTimersByTimeAsync(0); });
    expect([failed.has('No open times in the next 14 days.'), failed.has('Try again'), failed.has('Pick any other time')]).toEqual([true, false, true]);
  });

  it('2: an archived kind goes in with an empty id; a first day to come is where the list starts, one that is past is now', async () => {
    open = () => [];
    const r = await mount({ kind: { id: '', duration_minutes: 45 }, from: new Date(2027, 0, 18, 15) });
    expect(read.mock.calls[0][1]).toMatchObject({ from: jan(18, 0), durationMinutes: 45, sessionTypeId: '' });
    expect(r.has('No open times in the 14 days from Mon, Jan 18.')).toBe(true);
    await r.again({ from: new Date(2027, 0, 4) });
    expect(read.mock.calls[1][1].from).toBe(NOW.toISOString());
  });

  it('2, 5: a start left out is never offered, nor one that is too near; the hour that comes twice is told apart', async () => {
    open = () => [jan(13, 9, 45), jan(13, 10), jan(13, 11), jan(13, 12)];
    expect((await mount({ leaveOut: '2027-01-13T10:00:00-05:00' })).times()).toEqual(['11:00 AM', '12:00 PM']);
    await cleanup();
    jest.setSystemTime(new Date(2027, 10, 6, 12));
    open = () => ['2027-11-07T05:30:00Z', '2027-11-07T06:30:00Z', '2027-11-07T07:30:00Z'];
    expect((await mount()).times()).toEqual(['1:30 AM EDT', '1:30 AM EST', '2:30 AM']);
  });

  it('2: a refused start stays in its place, struck through and closed to a tap, also when the next read has it no more', async () => {
    const r = await mount({ value: FRI[1] });
    await r.again({ value: FRI[1], taken: FRI[1] });
    const check = async () => {
      expect([r.days()[1], r.times().slice(0, 3)]).toEqual(['[Fri 15]', ['8:00 AM', '-8:30 AM-', '9:00 AM']]);
      await fireEvent.press(r.getByLabelText('8:30 AM, just taken'));
      expect(StyleSheet.flatten(r.getByText('8:30 AM').props.style).textDecorationLine).toBe('line-through');
    };
    await check();
    open = () => OPEN.filter((start) => start !== FRI[1]);
    await wait(31_000);
    await check();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('2: midnight turns "Tomorrow" into "Today" on a page that stays open', async () => {
    jest.setSystemTime(new Date(2027, 0, 13, 23, 59));
    const r = await mount();
    await wait(61_000);
    await wait(); // the new day's first read
    expect(r.days()).toEqual(['[Today]', 'Tomorrow', 'Mon 18']);
  });

  it('2: the row of days slides as far as it must for the open day', async () => {
    const to = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    Object.assign(ScrollView.prototype, { scrollLeft: 0, clientWidth: 342 });
    const r = await mount();
    for (const [key, x] of [[14, 16], [15, 114], [18, 262]]) await fireEvent(r.getByTestId(`time-day-2027-01-${key}`).parent!, 'layout', { nativeEvent: { layout: { x, y: 0, width: 90, height: 44 } } });
    for (const word of ['Fri 15', 'Mon 18']) await r.tap(word);
    await wait();
    expect(to.mock.calls).toEqual([[{ x: 26, animated: true }]]);
  });
});

describe('4: what a later read may do', () => {
  it('4: the open day and the chosen time stay when they are listed no more; a day that has nothing left says so', async () => {
    const r = await mount();
    await r.tap('Fri 15');
    await r.tap('8:30 AM');
    open = () => [jan(13, 16), ...FRI.slice(2), jan(18, 9)];
    await wait(31_000);
    expect([r.days(), r.times().slice(0, 2)]).toEqual([['Today', '[Fri 15]', 'Mon 18'], ['[8:30 AM]', '9:00 AM']]);
    await r.tap('Mon 18');
    open = () => [jan(13, 16)];
    await wait(31_000);
    expect([r.days(), r.times(), r.has('No open times left on this day.')]).toEqual([['Today', 'Fri 15', '[Mon 18]'], [], true]);
    open = () => Promise.reject(offline);
    await wait(31_000);
    await r.tap('Fri 15');
    expect([r.days(), r.times(), r.has('Try again')]).toEqual([['Today', '[Fri 15]'], ['[8:30 AM]'], false]);
  });

  it('4: a late answer to another kind never lands under the newer one', async () => {
    const r = await mount();
    open = slow;
    await r.again({ kind: { id: 'kind-2', duration_minutes: 60 } });
    const late = answer;
    open = () => [jan(18, 9)];
    await r.again({ kind: { id: 'kind-3', duration_minutes: 90 } });
    await act(async () => { late(OPEN); await jest.advanceTimersByTimeAsync(0); });
    expect([r.days(), r.times()]).toEqual([['[Mon 18]'], ['9:00 AM']]);
  });
});

describe('2: any other time', () => {
  it('2: first the day, then the time, in the same place; the moment stands above the others, a listed one in its place', async () => {
    const sight = jest.spyOn(picker, 'bringInSight');
    const r = await mount();
    await r.tap('Pick any other time');
    expect(r.wheels()).toMatchObject({ mode: 'date', value: new Date(jan(14, 13)), minimumDate: new Date(2027, 0, 13), maximumDate: new Date(2028, 0, 12) });
    await r.turn(new Date(2027, 0, 26, 13));
    await r.tap('Done');
    expect(r.wheels()).toMatchObject({ mode: 'time', value: new Date(2027, 0, 26, 13) });
    await wait(500);
    await r.turn(new Date(2027, 0, 26, 7));
    expect(onChange).not.toHaveBeenCalled();
    await r.tap('Done');
    expect([onChange.mock.calls, r.wheels(), r.times()]).toEqual([[[jan(26, 7)]], undefined, ['[Tue, Jan 26, 7:00 AM]', '1:00 PM']]);
    expect((sight.mock.calls as unknown as [View][]).map(([chip]) => chip.props.testID)).toEqual(['time-alone']);
    for (const to of [new Date(2027, 0, 18, 7), new Date(2027, 0, 18, 9)]) {
      if (!r.wheels()) await r.tap('Pick any other time');
      await wait(500);
      await r.turn(to);
      await r.tap('Done');
    }
    expect([r.days()[2], r.times()]).toEqual(['[Mon 18]', ['[9:00 AM]']]);
  });

  it('2: a second tap on the words, or a tap on a time, closes it and chooses nothing else', async () => {
    const r = await mount();
    const other = () => r.getByRole('button', { name: 'Pick any other time' });
    await fireEvent.press(other());
    expect(other().props.accessibilityState).toEqual({ expanded: true });
    await wait(500);
    await fireEvent.press(other());
    expect([r.wheels(), onChange.mock.calls]).toEqual([undefined, []]);
    await wait(500);
    await fireEvent.press(other());
    await wait(500);
    await r.tap('1:00 PM');
    expect([r.wheels(), onChange.mock.calls]).toEqual([undefined, [[jan(14, 13)]]]);
  });

  it('2: a moment nearer than five minutes is not chosen: a sentence says so and the wheels stay', async () => {
    const r = await mount();
    await r.tap('Pick any other time');
    await r.turn(new Date(2027, 0, 13, 13));
    await r.tap('Done');
    await wait(500);
    await r.turn(new Date(2027, 0, 13, 9, 45));
    await r.tap('Done');
    expect(r.getByRole('alert').props.children).toBe('Pick a time at least 5 minutes from now.');
    expect([r.wheels()?.value, onChange.mock.calls]).toEqual([new Date(2027, 0, 13, 9, 45), []]);
    await r.turn(new Date(2027, 0, 13, 9, 50));
    await r.tap('Done');
    expect([onChange.mock.calls, r.queryByRole('alert')]).toEqual([[[jan(13, 9, 50)]], null]);
  });

  it('2: on Android the phone\u2019s two windows follow each other; Back in either chooses nothing', async () => {
    Platform.OS = 'android';
    const r = await mount();
    for (const day of [null, new Date(2027, 0, 26, 13)]) {
      await r.tap('Pick any other time');
      if (day) await r.turn(day);
      expect(r.wheels()?.mode).toBe(day ? 'time' : 'date');
      await act(async () => r.wheels()?.onDismiss?.());
      expect([r.wheels(), onChange.mock.calls]).toEqual([undefined, []]);
      await wait(500);
    }
  });
});

describe('fix round 1', () => {
  const NEAR = 'Pick a time at least 5 minutes from now.';
  let said: jest.SpyInstance;
  beforeEach(() => { said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined); });

  it.each([['ios', [[NEAR], [NEAR]]], ['android', []]] as const)('the sentence for a moment too near on %s: an iPhone is told to say it each time, Android reads its live region', async (system, calls) => {
    Platform.OS = system;
    const r = await mount();
    for (let i = 0; i < 2; i++) {
      if (!r.wheels()) await r.tap('Pick any other time');
      if (r.wheels()?.mode === 'date') await r.turn(new Date(2027, 0, 13, 13));
      if (system === 'ios' && r.wheels()?.mode === 'date') await r.tap('Done');
      await wait(500);
      await r.turn(new Date(2027, 0, 13, 9, 45));
      if (system === 'ios') await r.tap('Done');
      expect(r.getByRole('alert').props).toMatchObject({ children: NEAR, accessibilityLiveRegion: 'polite' });
    }
    expect([said.mock.calls, onChange.mock.calls]).toEqual([calls, []]);
  });

  it('ten quick taps on a time are one: the grid rises under the finger as the moment above it goes, and no neighbour is taken', async () => {
    const r = await mount({ value: jan(26, 7) });
    await r.tap('Fri 15');
    for (const word of ['9:00 AM', ...Array.from({ length: 9 }, () => '10:30 AM')]) { await r.tap(word); await wait(120); }
    expect([onChange.mock.calls, r.times()[2]]).toEqual([[[jan(15, 9)]], '[9:00 AM]']);
    await wait(400);
    await r.tap('10:30 AM');
    expect(onChange.mock.calls).toEqual([[jan(15, 9)], [jan(15, 10, 30)]]);
  });

  it('the start left out is not handed over by the wheels either: they close and nothing is chosen; its day can still be picked', async () => {
    const r = await mount({ value: jan(14, 14), leaveOut: '2027-01-14T14:00:00-05:00' });
    await r.tap('Pick any other time');
    await r.tap('Done');
    expect(r.wheels()).toMatchObject({ mode: 'time', value: new Date(2027, 0, 14, 14) });
    await wait(500);
    await r.tap('Done');
    expect([r.wheels(), onChange.mock.calls, r.has(NEAR)]).toEqual([undefined, [], false]);
  });

  it('a time that stands is no wide chip while the list is read for the first time; it is one when that read has failed, also while it is tried again', async () => {
    open = slow;
    const r = await mount({ value: FRI[2] });
    expect([!!r.getByLabelText('Loading open times'), r.times()]).toEqual([true, []]);
    await act(async () => { answer(OPEN); await jest.advanceTimersByTimeAsync(0); });
    expect([r.days()[1], r.times()[2]]).toEqual(['[Fri 15]', '[9:00 AM]']);
    await r.unmount();
    open = () => Promise.reject(offline);
    const failed = await mount({ value: FRI[2] });
    expect(failed.times()).toEqual(['[Fri, Jan 15, 9:00 AM]']);
    open = slow;
    await failed.tap('Try again');
    await wait();
    expect(failed.times()).toEqual(['[Fri, Jan 15, 9:00 AM]']);
  });

  it('a moment picked with the wheels while the list is still read for the first time is shown at once', async () => {
    open = slow;
    const r = await mount({ value: FRI[2] });
    await r.tap('Pick any other time');
    await r.turn(new Date(2027, 0, 26, 9));
    await r.tap('Done');
    await wait(500);
    await r.tap('Done');
    expect([onChange.mock.calls, !!r.getByLabelText('Loading open times'), r.times()]).toEqual([[[jan(26, 9)]], true, ['[Tue, Jan 26, 9:00 AM]']]);
  });

  it('the clock is read at the press: a time that has come too near on a page that stood is not chosen and says why, any other time starts at one that can be picked', async () => {
    open = () => [jan(13, 9, 50), jan(13, 11)];
    const r = await mount();
    await wait(4 * 60_000 + 20_000); // 9:45:20, and each read since said the same
    expect(r.times()).toEqual(['9:50 AM', '11:00 AM']);
    await r.tap('9:50 AM');
    expect([onChange.mock.calls, r.getByRole('alert').props.children, said.mock.calls, r.times()]).toEqual([[], NEAR, [[NEAR]], ['11:00 AM']]);
    await r.unmount();
    open = () => [];
    const late = await mount();
    await wait(2 * 60 * 60_000);
    await late.tap('Pick any other time');
    expect(+late.wheels()!.value).toBeGreaterThanOrEqual(Date.now() + 5 * 60_000);
  });
});

it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2].map((text) => [width, text] as const)))('2: %i wide, text at %d: no word is cut or broken, every button is 44 or more', async (width, fontScale) => {
  const size = phone(width, fontScale);
  const r = await mount({ value: jan(26, 7), taken: FRI[4], clientZone: 'Asia/Tokyo', clientName: 'Maximiliana' });
  for (const word of ['Fri 15', 'More times', 'Pick any other time']) { await r.tap(word); await wait(500); }
  const role = (p: Placed) => String(p.part.props.accessibilityRole);
  const box = (style: object, inside: unknown) => ({ type: 'View', props: { style }, children: [inside] }) as Part;
  const all = onPhone([box({ paddingHorizontal: 24 }, box({ padding: 16 }, r.toJSON()))], size);
  const chips = all.filter((p) => ['radio', 'button', 'tab'].includes(role(p)));
  expect(chips.length).toBe(17); // three days, the chosen moment, eleven times, Pick any other time, Done
  expect(chips.filter((p) => Math.min(p.width, p.height) < 43.9 || (role(p) !== 'tab' && p.x + p.width > width - 39.9))).toEqual([]);
  const cells = all.filter(({ part }) => /^time-2027/.test(String(part.props.testID)));
  expect(new Set(cells.map((c) => Math.round(c.height)))).toEqual(new Set([Math.max(44, Math.round(20 * fontScale + 18))])); // each word on one line
  expect(new Set(cells.map((c) => Math.round(c.x))).size).toBe(width === 320 && fontScale === 2 ? 1 : fontScale === 1 || (width === 390 && fontScale === 1.3) ? 3 : 2);
});
