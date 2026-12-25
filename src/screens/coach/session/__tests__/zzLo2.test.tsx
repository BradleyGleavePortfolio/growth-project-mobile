/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * Seat LO, round 2: attacks on where the calendar starts, which day stands open and what the page gets.
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions, Platform } from 'react-native';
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
const never = () => new Promise<string[]>(() => undefined);
const offline = () => { const p = Promise.reject<string[]>(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' })); p.catch(() => undefined); return p; };
const os = Platform.OS;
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
afterEach(async () => { await cleanup(); client.clear(); Platform.OS = os; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
function Page({ value: at = null, ...props }: Partial<TimeChoiceProps>) {
  const [value, set] = useState<string | null>(at);
  return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 45 }} value={value} onChange={(start) => { onChange(start); set(start); }} {...props} />;
}
async function mount(props: Partial<TimeChoiceProps>) {
  const page = (next: Partial<TimeChoiceProps>) => <QueryClientProvider client={client}><Page {...next} /></QueryClientProvider>;
  const r = await render(page(props));
  await wait();
  return {
    r,
    again: async (next: Partial<TimeChoiceProps>) => { await r.rerender(page(next)); await wait(); },
    turn: (to: Date) => act(async () => r.getByTestId('time-wheels').props.onValueChange({}, to)),
    dim: () => r.queryAllByRole('radio').filter((n) => n.props.accessibilityState.disabled).map((n) => within(n).getByText(/./).props.children),
    has: (words: string) => r.queryAllByText(words).length > 0,
    tap: (words: string) => fireEvent.press(r.getByText(words)),
    openDay: () => r.queryAllByRole('tab').filter((n) => n.props.accessibilityState.selected).map((n) => within(n).getByText(/./).props.children),
    chosen: () => r.queryAllByRole('radio').filter((n) => n.props.accessibilityState.checked).map((n) => within(n).getByText(/./).props.children),
    wheels: () => r.queryByTestId('time-wheels')?.props as { mode: string; value: Date; onValueChange: (e: object, d: Date) => void },
  };
}


const other = 'Pick any other time';

describe('A: no day stands open, because there is no list', () => {
  it('A1 a day was tapped, then another kind is read for the first time: the calendar starts at the chosen time or on the tapped day, not today', async () => {
    const p = await mount({ value: OPEN[0] });
    await p.tap('Tue 19');
    open = never();
    await p.again({ kind: { id: 'kind-2', duration_minutes: 60 } });
    expect(p.has('Tue 19')).toBe(false);
    await p.tap(other);
    expect([18, 19]).toContain(p.wheels().value.getDate());
  });
  it('A1b the same with no day tapped: the chosen time', async () => {
    const p = await mount({ value: OPEN[0] });
    open = never();
    await p.again({ kind: { id: 'kind-2', duration_minutes: 60 } });
    await p.tap(other);
    expect(p.wheels().value.toISOString()).toBe(OPEN[0]);
  });
  it('A2 a day was tapped, midnight passes without signal: the chosen time stands above, the calendar starts there or on the tapped day', async () => {
    const p = await mount({ value: OPEN[0] });
    await p.tap('Tue 19');
    open = offline();
    await wait(15 * 60 * 60_000);
    await wait(1000);
    expect([p.has('Try again'), p.chosen()]).toEqual([true, ['Mon, Jan 18, 9:00 AM']]);
    await p.tap(other);
    expect([18, 19]).toContain(p.wheels().value.getDate());
  });
  it.each<[string, () => string[] | Promise<string[]>]>([['nothing is open', () => []], ['the list is still read', never], ['the list could not be read', offline]])('A3 the list starts on Jan 25, nothing chosen, %s: the calendar does not start before that day', async (_n, how) => {
    open = how();
    const p = await mount({ from: new Date(2027, 0, 25) });
    await p.tap(other);
    expect(p.wheels().value.getDate()).toBe(25);
  });
});

describe('B: refused', () => {
  it.each<[string, Partial<TimeChoiceProps>]>([['the page keeps it as the choice', { value: jan(29, 10), taken: jan(29, 10) }], ['the page has no choice any more', { value: null, taken: jan(29, 10) }]])('B1 a refused moment beyond the row, %s: the calendar starts on its day', async (_n, props) => {
    const p = await mount(props);
    expect(p.dim()).toEqual(['Fri, Jan 29, 10:00 AM']);
    await p.tap(other);
    expect(p.wheels().value.getDate()).toBe(29);
  });
  it('B2 the part stays on the page: Tuesday 9:45 chosen, refused, unlisted; the day stays, the next choice is of that day, any other time starts there', async () => {
    const p = await mount({ value: OPEN[0] });
    await p.tap('Tue 19');
    await p.tap('9:45 AM');
    open = OPEN.filter((s) => s !== jan(19, 9, 45));
    await p.again({ taken: jan(19, 9, 45) });
    await wait(31_000);
    expect([p.openDay(), p.dim(), p.chosen()]).toEqual([['Tue 19'], ['9:45 AM'], []]);
    await p.tap(other);
    expect(p.wheels().value.getDate()).toBe(19);
    await p.tap(other);
    await p.tap('Wed 20');
    await p.tap(other);
    expect(p.wheels().value.toISOString()).toBe(jan(20, 9));
    await p.tap(other);
    await p.tap('9:45 AM');
    expect(onChange.mock.calls).toEqual([[jan(19, 9, 45)], [jan(20, 9, 45)]]);
  });
  it('B3 opened anew on the refused start while the list is still read: it stands dim above the loading lines, its day opens as the list comes', async () => {
    let answer: (s: string[]) => void = () => undefined;
    open = new Promise<string[]>((done) => { answer = done; });
    const p = await mount({ value: jan(19, 9, 45), taken: jan(19, 9, 45) });
    expect(p.dim()).toEqual(['Tue, Jan 19, 9:45 AM']);
    await act(async () => { answer(OPEN.filter((s) => s !== jan(19, 9, 45))); await jest.advanceTimersByTimeAsync(0); });
    expect([p.openDay(), p.dim(), p.chosen()]).toEqual([['Tue 19'], ['Tue, Jan 19, 9:45 AM'], []]);
  });
});

describe('C: whole ways', () => {
  it.each(['ios', 'android'] as const)('C1 on %s: Monday suggested, Tuesday looked at, the calendar turned to Wednesday, 10:00: the page gets Wednesday 10:00, Wednesday opens, then Thursday noon by the same way', async (system) => {
    Platform.OS = system;
    const p = await mount({ value: OPEN[0] });
    const way = async (day: Date, at: Date) => {
      await p.tap(other);
      await p.turn(day);
      if (system === 'ios') { await p.tap('Done'); await wait(500); }
      expect(p.wheels().mode).toBe('time');
      await p.turn(at);
      if (system === 'ios') { await p.tap('Done'); await wait(500); }
    };
    await p.tap('Tue 19');
    await way(new Date(2027, 0, 20, 9), new Date(2027, 0, 20, 10));
    expect([onChange.mock.calls, p.openDay(), p.chosen()]).toEqual([[[jan(20, 10)]], ['Wed 20'], ['Wed, Jan 20, 10:00 AM']]);
    await p.tap('Mon 18');
    await way(new Date(2027, 0, 21, 9), new Date(2027, 0, 21, 12));
    expect([onChange.mock.calls[1], p.openDay(), p.chosen()]).toEqual([[jan(21, 12)], ['Mon 18'], ['Thu, Jan 21, 12:00 PM']]);
    await p.tap(other);
    expect(p.wheels().value.toISOString()).toBe(jan(21, 12));
  });
  it('C2 Tuesday looked at, the calendar turned back to Monday 9:00, the time that is chosen already: its day opens, so the choice is in sight', async () => {
    const p = await mount({ value: OPEN[0] });
    await p.tap('Tue 19');
    await p.tap(other);
    await p.turn(new Date(2027, 0, 18, 9));
    await p.tap('Done');
    await wait(500);
    await p.tap('Done');
    expect(onChange.mock.calls).toEqual([[OPEN[0]]]);
    expect([p.openDay(), p.chosen()]).toEqual([['Mon 18'], ['9:00 AM']]);
  });
  it('C3 a double tap on a time that moves the words "Pick any other time" under the finger opens no calendar', async () => {
    const p = await mount({ value: jan(29, 7) });
    await p.tap('9:00 AM');
    await wait(120);
    await p.tap(other);
    expect(p.wheels()).toBeUndefined();
  });
  it('C4 the choice is taken away by the page after a look at Tuesday, and one is put there: nothing jumps but to a new choice', async () => {
    const p = await mount({ value: OPEN[0] });
    await p.tap('Tue 19');
    await p.tap('10:30 AM');
    await wait(31_000);
    expect([p.openDay(), p.chosen(), onChange.mock.calls]).toEqual([['Tue 19'], ['10:30 AM'], [[jan(19, 10, 30)]]]);
    await p.tap(other);
    expect(p.wheels().value.toISOString()).toBe(jan(19, 10, 30));
    await p.tap('Tue 19'); // a tap on the day that is open closes the calendar and starts at the choice of that day
    await p.tap(other);
    expect(p.wheels().value.toISOString()).toBe(jan(19, 10, 30));
  });
});

describe('E: more', () => {
  it('E1 another kind is read for the first time while Monday 9:00 stands chosen: the chosen time stays in sight', async () => {
    const p = await mount({ value: OPEN[0] });
    open = never();
    await p.again({ kind: { id: 'kind-2', duration_minutes: 60 } });
    expect(p.chosen()).toEqual(['Mon, Jan 18, 9:00 AM']);
  });
  it('E2 the refused start was the only one of its day, opened anew: the calendar starts on that day', async () => {
    open = OPEN.filter((s) => new Date(s).getDate() !== 19);
    const p = await mount({ value: jan(19, 9, 45), taken: jan(19, 9, 45) });
    expect([p.openDay(), p.dim()]).toEqual([['Mon 18'], ['Tue, Jan 19, 9:45 AM']]);
    await p.tap(other);
    expect(p.wheels().value.toISOString()).toBe(jan(19, 9, 45));
  });
  it('E3 a page that suggests a time only after the coach has looked at Tuesday: Tuesday stays open', async () => {
    let put: (v: string | null) => void = () => undefined;
    const Late = () => { const [v, set] = useState<string | null>(null); put = set; return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 45 }} value={v} onChange={set} />; };
    const r = await render(<QueryClientProvider client={client}><Late /></QueryClientProvider>);
    await wait();
    await fireEvent.press(r.getByText('Tue 19'));
    await act(async () => put(OPEN[0]));
    expect(r.getByTestId('time-day-2027-01-19').props.accessibilityState).toEqual({ selected: true });
  });
});
