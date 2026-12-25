/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * Review seat, throwaway: what "Pick any other time" starts from, which day stands open and what the page gets.
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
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
import { TimeChoice, type TimeChoiceProps } from '../TimeChoice';

jest.setTimeout(300_000);
const read = schedulingApi.getOpenSlots as jest.Mock;
const jan = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).toISOString();
const OPEN = [18, 19, 20].flatMap((day) => [jan(day, 9), jan(day, 9, 45), jan(day, 10, 30)]);
let open: () => string[] | Promise<string[]>;
const onChange = jest.fn();
let haptic: jest.SpyInstance;
let clients: QueryClient[] = [];
const phone = (width: number, fontScale: number) => { const size = { width, height: 844, scale: 3, fontScale }; Dimensions.set({ window: size, screen: size }); return size; };

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 13, 9, 41) });
  phone(390, 1);
  haptic = jest.spyOn(HapticService, 'selection').mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  open = () => OPEN;
  read.mockImplementation(async () => ({ timezone: 'America/New_York', slots: (await open()).map((start_at) => ({ start_at, end_at: start_at })) }));
});
afterEach(async () => { await cleanup(); clients.forEach((c) => c.clear()); clients = []; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });
const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

let refuse: (next: { value: string | null; taken?: string }) => void;
let kindTo: (id: string) => void;
/** A page that owns the choice; `closes`: its row Time closes with each choice, as in COACH-BOOK-M. */
function Page({ value: at = null, taken: gone, closes = false, ...props }: Partial<TimeChoiceProps> & { closes?: boolean }) {
  const [state, set] = useState<{ value: string | null; taken?: string; shown: boolean }>({ value: at, taken: gone, shown: true });
  const [id, setId] = useState('kind-1');
  refuse = (next) => set({ taken: undefined, ...next, shown: true });
  kindTo = setId;
  if (!state.shown) return null;
  return <TimeChoice coachId="coach-1" kind={{ id, duration_minutes: 45 }} value={state.value} taken={state.taken} onChange={(start) => { onChange(start); set({ value: start, taken: undefined, shown: !closes }); }} {...props} />;
}
async function mount(props: Partial<TimeChoiceProps> & { closes?: boolean } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  const r = await render(<QueryClientProvider client={client}><Page {...props} /></QueryClientProvider>);
  await wait();
  const words = (n: Parameters<typeof within>[0]) => within(n).getByText(/./).props.children as string;
  return {
    r,
    has: (w: string) => r.queryAllByText(w).length > 0,
    tap: (w: string) => fireEvent.press(r.getByText(w)),
    openDay: () => r.queryAllByRole('tab').filter((n) => n.props.accessibilityState.selected).map(words).join(),
    radios: () => r.queryAllByRole('radio').map((n) => (n.props.accessibilityState.checked ? `[${words(n)}]` : n.props.accessibilityState.disabled ? `-${words(n)}-` : words(n))),
    wheels: () => r.queryByTestId('time-wheels')?.props as { mode: string; value: Date; onValueChange: (e: object, d: Date) => void } | undefined,
  };
}

describe('the table: the day that stands open, where the calendar starts, what two times Done hand over', () => {
  const states: [string, Partial<TimeChoiceProps>, string, string][] = [
    ['nothing chosen', {}, 'Mon 18', jan(18, 9)],
    ['a listed time', { value: OPEN[1] }, 'Mon 18', jan(18, 9, 45)],
    ['one of the wheels on a day of the row', { value: jan(20, 11) }, 'Wed 20', jan(20, 11)],
    ['one of the wheels on another day', { value: jan(26, 9) }, 'Mon 18', jan(26, 9)],
    ['refused, still the choice', { value: OPEN[4], taken: OPEN[4] }, 'Tue 19', jan(19, 9, 45)],
    ['refused, nothing chosen', { taken: OPEN[4] }, 'Tue 19', jan(19, 9)],
    ['refused, another one chosen', { value: OPEN[7], taken: OPEN[4] }, 'Wed 20', jan(20, 9, 45)],
  ];
  it.each(states)('%s: untouched', async (_n, props, day, start) => {
    const { openDay, tap, wheels } = await mount(props);
    expect(openDay()).toBe(day);
    await tap('Pick any other time');
    expect(wheels()?.value.toISOString()).toBe(start);
    await tap('Done');
    await wait(500);
    await tap('Done');
    expect(onChange.mock.calls).toEqual([[start]]);
  });
  it.each(states.flatMap(([n, props, day, start]) => [['Mon 18', 18], ['Tue 19', 19], ['Wed 20', 20]].map(([word, d]) => [n, word, props, day === word && props.value && !(props.value === jan(26, 9)) ? start : jan(d as number, 9)] as const)))('%s, then %s tapped', async (_n, word, props, start) => {
    const { openDay, tap, wheels } = await mount(props);
    await tap(word as string);
    expect(openDay()).toBe(word);
    await wait(31_000); // a read lands in between
    expect(openDay()).toBe(word);
    await tap('Pick any other time');
    expect(wheels()?.value.toISOString()).toBe(start);
    await wait(31_000); // and one more under the open calendar
    await tap('Done');
    await wait(500);
    await tap('Done');
    expect(onChange.mock.calls).toEqual([[start]]);
    expect(openDay()).toBe(word);
  });
});

it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2].map((text) => [width, text] as const)))('MORE %i wide, text %d: the second tap of a double tap on "More times" takes no time', async (width, fontScale) => {
  const size = phone(width, fontScale);
  open = () => Array.from({ length: 14 }, (_, i) => jan(18, 8, i * 30));
  const { r } = await mount();
  const laid = () => { const box = (style: object, inside: unknown) => ({ type: 'View', props: { style }, children: [inside] }) as Part; return onPhone([box({ paddingHorizontal: 24 }, box({ padding: 16 }, r.toJSON()))], size); };
  const more = laid().find((p) => p.part.props.testID === 'time-more') as Placed;
  const finger = { x: more.x + more.width / 2, y: more.y + more.height / 2 };
  await fireEvent.press(r.getByTestId('time-more'));
  await wait(200);
  const under = laid().filter((p) => p.part.props.accessibilityRole === 'radio' && finger.x >= p.x && finger.x <= p.x + p.width && finger.y >= p.y && finger.y <= p.y + p.height);
  for (const p of under) await fireEvent.press(r.getByTestId(String(p.part.props.testID)));
  expect({ under: under.map((p) => p.part.props.testID), page: onChange.mock.calls }).toEqual({ under: expect.any(Array), page: [] });
});

describe('MOVE: a time of the wheels outside the row was refused and nothing is chosen (COACH-SESSION-MOVE-M, point 3)', () => {
  it('"Pick any other time" starts on the day that was picked, not on the first open day', async () => {
    const { tap, wheels, openDay, radios } = await mount();
    await tap('Pick any other time');
    for (let i = 0; i < 2; i++) { await act(async () => wheels()?.onValueChange({}, new Date(2027, 0, 26, 11))); await tap('Done'); await wait(500); }
    expect(onChange.mock.calls).toEqual([[jan(26, 11)]]);
    await act(async () => refuse({ value: null, taken: jan(26, 11) }));
    await wait();
    expect([openDay(), radios()[0]]).toEqual(['Mon 18', '-Tue, Jan 26, 11:00 AM-']);
    await tap('Pick any other time');
    expect(wheels()?.value.getDate()).toBe(26);
  });
});

describe('LOAD: a day was tapped, then a new list is read', () => {
  it('midnight, no signal: "Pick any other time" starts at the chosen time or on the tapped day, not at the next hour of today', async () => {
    jest.setSystemTime(new Date(2027, 0, 17, 23, 58));
    const { tap, wheels, openDay } = await mount({ value: OPEN[1] });
    await tap('Tue 19');
    expect(openDay()).toBe('Tue 19');
    open = () => new Promise(() => undefined);
    await wait(3 * 60_000);
    expect(openDay()).toBe('');
    await tap('Pick any other time');
    expect([18, 19].map((d) => jan(d, 9)).concat(OPEN[1])).toContain(wheels()?.value.toISOString());
  });
  it('another kind, slow: the same', async () => {
    const { tap, wheels } = await mount({ value: OPEN[1] });
    await tap('Tue 19');
    open = () => new Promise(() => undefined);
    await act(async () => kindTo('kind-2'));
    await tap('Pick any other time');
    expect([19].map((d) => jan(d, 9)).concat(OPEN[1])).toContain(wheels()?.value.toISOString());
  });
  it('another kind, slow, no day tapped: the chosen time', async () => {
    const { tap, wheels } = await mount({ value: OPEN[1] });
    open = () => new Promise(() => undefined);
    await act(async () => kindTo('kind-2'));
    await tap('Pick any other time');
    expect(wheels()?.value.toISOString()).toBe(OPEN[1]);
  });
});

describe('BOOK: the row closes with each choice and opens again after a refusal', () => {
  it.each([['the choice stays beside it', true], ['nothing is chosen', false]])('%s: its day stands open, dim, and the next choice is what the page gets', async (_n, stays) => {
    const { tap, openDay, radios } = await mount({ value: OPEN[0], closes: true });
    await tap('Tue 19');
    await tap('9:45 AM');
    expect(onChange.mock.calls).toEqual([[OPEN[4]]]);
    await wait(61_000);
    open = () => OPEN.filter((s) => s !== OPEN[4]);
    await act(async () => refuse({ value: stays ? OPEN[4] : null, taken: OPEN[4] }));
    await wait();
    expect([openDay(), radios()]).toEqual(['Tue 19', ['-Tue, Jan 19, 9:45 AM-', '9:00 AM', '10:30 AM']]);
    await tap('10:30 AM');
    expect(onChange.mock.calls[1]).toEqual([OPEN[5]]);
  });
});

describe('two taps at once', () => {
  it('a day and a time in one moment: the time is the choice and its day stands open', async () => {
    const { r, openDay } = await mount();
    const [day, time] = [r.getByTestId('time-day-2027-01-19'), r.getByText('9:45 AM')];
    await act(async () => { void fireEvent.press(day); void fireEvent.press(time); });
    expect([onChange.mock.calls, openDay()]).toEqual([[[OPEN[1]]], 'Mon 18']);
  });
  it('two times in one moment: the first', async () => {
    const { r, radios } = await mount();
    const [a, b] = [r.getByText('9:45 AM'), r.getByText('10:30 AM')];
    await act(async () => { void fireEvent.press(a); void fireEvent.press(b); });
    expect([onChange.mock.calls, radios()]).toEqual([[[OPEN[1]]], ['9:00 AM', '[9:45 AM]', '10:30 AM']]);
  });
  it('NOTE an ignored second tap gives no tick', async () => {
    const { tap } = await mount();
    await tap('9:45 AM');
    haptic.mockClear();
    await wait(150);
    await tap('10:30 AM');
    expect([onChange.mock.calls.length, haptic.mock.calls.length]).toEqual([1, 0]);
  });
  it('a double tap on Done of a moment too near: nothing is chosen', async () => {
    const { tap, wheels } = await mount({ value: jan(13, 11) });
    await tap('Pick any other time');
    await tap('Done');
    await wait(500);
    await act(async () => wheels()?.onValueChange({}, new Date(2027, 0, 13, 9, 45)));
    await tap('Done');
    await wait(150);
    await tap('Done');
    expect([onChange.mock.calls, wheels()?.mode]).toEqual([[], 'time']);
  });
});

describe('the night the clocks go back', () => {
  const [first, second] = ['2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z'];
  beforeEach(() => jest.setSystemTime(new Date(2027, 10, 4, 12)));
  it('only the second 1:30 is left on the tapped day: the calendar starts there and the page gets the second', async () => {
    open = () => ['2027-11-05T15:00:00.000Z', second];
    const { tap, wheels, r } = await mount({ value: '2027-11-05T15:00:00.000Z' });
    await fireEvent.press(r.getByTestId('time-day-2027-11-07'));
    await tap('Pick any other time');
    expect(wheels()?.value.toISOString()).toBe(second);
    await tap('Done');
    await wait(500);
    await tap('Done');
    expect(onChange.mock.calls).toEqual([[second]]);
  });
  it.each([[first, second], [second, first]])('left out %s: the other one is still handed over', async (leaveOut, other) => {
    open = () => [first, second];
    const { tap, wheels, radios } = await mount({ leaveOut, value: other });
    expect(radios()).toHaveLength(1);
    await tap('Pick any other time');
    expect(wheels()?.value.toISOString()).toBe(other);
    await tap('Done');
    await wait(500);
    await tap('Done');
    expect(onChange.mock.calls).toEqual([[other]]);
  });
});

describe('second run', () => {
  it('MOVE by the page: the refused time of the wheels stays as value beside taken: the calendar starts on its day', async () => {
    const { tap, wheels, radios } = await mount({ value: jan(26, 11), taken: jan(26, 11) });
    expect(radios()[0]).toBe('-Tue, Jan 26, 11:00 AM-');
    await tap('Pick any other time');
    expect(wheels()?.value.toISOString()).toBe(jan(26, 11));
  });
  it('MOVE to its end: after the refusal two times Done hand over the first open day, not the day that was picked', async () => {
    const { tap } = await mount({ taken: jan(23, 11) }); // a Saturday, not in the row
    await tap('Pick any other time');
    await tap('Done');
    await wait(500);
    await tap('Done');
    expect(new Date(onChange.mock.calls[0][0]).getDate()).toBe(23);
  });
  it.each([[375, 1], [390, 1], [390, 1.3]])('BOOK %i wide, text %d: the double tap on "More times" where a choice closes the row', async (width, fontScale) => {
    phone(width, fontScale);
    open = () => Array.from({ length: 14 }, (_, i) => jan(18, 8, i * 30));
    const { r } = await mount({ closes: true, value: jan(18, 9) });
    await fireEvent.press(r.getByTestId('time-more'));
    await wait(200);
    await fireEvent.press(r.getByTestId(`time-${jan(18, 12, 30)}`));
    expect([onChange.mock.calls, !!r.queryByTestId('time-choice')]).toEqual([[], true]);
    await wait(500);
    await fireEvent.press(r.getByTestId(`time-${jan(18, 12, 30)}`));
    expect(onChange.mock.calls).toEqual([[jan(18, 12, 30)]]);
  });
  it.each([375, 390])('RETRY %i wide: the second tap of a double tap on "Try again" takes no time when the answer is quick', async (width) => {
    const size = phone(width, 1);
    open = () => Promise.reject(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));
    const { r } = await mount();
    const laid = () => { const box = (style: object, inside: unknown) => ({ type: 'View', props: { style }, children: [inside] }) as Part; return onPhone([box({ paddingHorizontal: 24 }, box({ padding: 16 }, r.toJSON()))], size); };
    const again = laid().find((p) => p.part.props.testID === 'time-error-retry') as Placed;
    const finger = { x: again.x + again.width / 2, y: again.y + again.height / 2 };
    open = () => OPEN;
    await fireEvent.press(r.getByTestId('time-error-retry'));
    await wait(150);
    const under = laid().filter((p) => ['radio', 'tab'].includes(String(p.part.props.accessibilityRole)) && finger.x >= p.x && finger.x <= p.x + p.width && finger.y >= p.y && finger.y <= p.y + p.height);
    for (const p of under) await fireEvent.press(r.getByTestId(String(p.part.props.testID)));
    expect({ under: under.map((p) => p.part.props.testID), page: onChange.mock.calls }).toEqual({ under: [], page: [] });
  });
  it('a day tapped while a listed time is chosen, the read then drops that time and that day: the calendar starts on the tapped day', async () => {
    const { tap, wheels, openDay } = await mount({ value: OPEN[1] });
    await tap('Wed 20');
    open = () => OPEN.filter((s) => new Date(s).getDate() === 19);
    await wait(31_000);
    expect(openDay()).toBe('Wed 20');
    await tap('Pick any other time');
    expect(wheels()?.value.toISOString()).toBe(jan(20, 12));
  });
  it('the app stood two hours: the chosen time has passed; the calendar starts at the soonest, never in the past', async () => {
    const { tap, wheels } = await mount({ value: jan(13, 10) });
    open = () => [];
    await wait(2 * 3600_000);
    await tap('Pick any other time');
    expect(+(wheels()?.value ?? 0)).toBeGreaterThanOrEqual(Date.now() + 5 * 60_000);
    expect(wheels()?.value.getDate()).toBe(13);
  });
});
