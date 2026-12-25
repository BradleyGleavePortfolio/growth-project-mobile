/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions, Platform } from 'react-native';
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
const [os, NOW] = [Platform.OS, new Date(2027, 0, 13, 9, 41)]; // a Wednesday
const jan = (day: number, hour: number, minute = 0) => new Date(2027, 0, day, hour, minute).toISOString();
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
let open: (id: string) => string[] | Promise<string[]>;
let clients: QueryClient[] = [];
const onChange = jest.fn();
let announce: jest.SpyInstance;
const phone = (width: number, fontScale: number) => { const size = { width, height: 667, scale: 2, fontScale }; Dimensions.set({ window: size, screen: size }); return size; };
/** The server's own cut: nothing nearer than five minutes at the moment it answers. */
const served = (starts: string[]) => starts.filter((s) => Date.parse(s) >= Date.now() + 5 * 60_000);

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  phone(390, 1);
  jest.spyOn(HapticService, 'selection').mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  announce = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  read.mockImplementation(async (_c: string, a: { sessionTypeId: string }) => ({ timezone: 'America/New_York', slots: served(await open(a.sessionTypeId)).map((start_at) => ({ start_at, end_at: start_at })) }));
});
afterEach(async () => { await cleanup(); clients.forEach((c) => c.clear()); clients = []; Platform.OS = os; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
function Page({ value: at = null, ...props }: Partial<TimeChoiceProps>) {
  const [value, set] = useState<string | null>(at);
  return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 30 }} value={value} onChange={(start) => { onChange(start); set(start); }} {...props} />;
}
async function mount(props: Partial<TimeChoiceProps> = {}, client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })) {
  clients.push(client);
  const page = (next: Partial<TimeChoiceProps>) => <QueryClientProvider client={client}><Page {...next} /></QueryClientProvider>;
  const r = await render(page(props));
  await wait();
  const words = (n: Parameters<typeof within>[0]) => within(n).getByText(/./).props.children as string;
  return {
    ...r, client, again: async (next: Partial<TimeChoiceProps>) => { await r.rerender(page(next)); await wait(); },
    days: () => r.queryAllByRole('tab').map((n) => (n.props.accessibilityState.selected ? `[${words(n)}]` : words(n))),
    times: () => r.queryAllByRole('radio').map((n) => (n.props.accessibilityState.checked ? `[${words(n)}]` : n.props.accessibilityState.disabled ? `-${words(n)}-` : words(n))),
    tap: (w: string) => fireEvent.press(r.getByText(w)), has: (w: string) => r.queryAllByText(w).length > 0,
    turn: (to: Date) => act(async () => r.getByTestId('time-wheels').props.onValueChange({}, to)),
    wheels: () => r.queryByTestId('time-wheels')?.props as { mode: string; value: Date; minimumDate?: Date } | undefined,
  };
}

it('A1 PR body: a moment under five minutes away never reaches onChange, also from a chip that has stood a while', async () => {
  open = () => [jan(13, 9, 50), jan(13, 11)];
  const r = await mount();
  await wait(4 * 60_000 + 20_000); // 9:45:20: the last read was at 9:45:00
  expect(r.times()).toEqual(['9:50 AM', '11:00 AM']);
  await r.tap('9:50 AM');
  expect(onChange.mock.calls).toEqual([]);
});

it('A1b the chip goes with the next read', async () => {
  open = () => [jan(13, 9, 50), jan(13, 11)];
  const r = await mount();
  await wait(4 * 60_000 + 50_000);
  expect(r.times()).toEqual(['11:00 AM']);
});

it('A2 a list that stood for two hours: the wheels open at a moment that can be picked', async () => {
  open = () => [];
  const r = await mount();
  await wait(2 * 3600_000);
  await r.tap('Pick any other time');
  expect(+r.wheels()!.value).toBeGreaterThanOrEqual(Date.now() + 5 * 60_000);
});

const MON = [jan(18, 8), jan(18, 9), jan(18, 10)];
it('A3 COACH-BOOK-M 7: the row Time was closed by the choice and opens again after SLOT_TAKEN: the refused start in its place, on its own day', async () => {
  open = () => [jan(14, 13), ...MON];
  const first = await mount();
  await first.tap('Mon 18');
  await first.tap('9:00 AM');
  await first.unmount(); // a choice closes the row
  await wait(90_000);
  open = () => [jan(14, 13), MON[0], MON[2]]; // the server has it no more
  const r = await mount({ value: null, taken: MON[1] }, first.client);
  expect([r.days(), r.times()]).toEqual([['Tomorrow', '[Mon 18]'], ['8:00 AM', '-9:00 AM-', '10:00 AM']]);
});

it('A3b the same with the value kept beside taken', async () => {
  open = () => [jan(14, 13), MON[0], MON[2]];
  const r = await mount({ value: MON[1], taken: MON[1] });
  expect([r.days(), r.times()]).toEqual([['Tomorrow', '[Mon 18]'], ['8:00 AM', '-9:00 AM-', '10:00 AM']]);
});

it('A4 a start left out is not handed over by the wheels either', async () => {
  open = () => [jan(14, 13), jan(14, 15)];
  const r = await mount({ leaveOut: jan(14, 14) });
  await r.tap('Pick any other time');
  await r.tap('Done');
  await wait(500);
  await r.turn(new Date(2027, 0, 14, 14));
  await r.tap('Done');
  expect(onChange.mock.calls).toEqual([]);
});

it('A5 on an iPhone "Pick a time at least 5 minutes from now." is read out', async () => {
  open = () => [];
  const r = await mount();
  await r.tap('Pick any other time');
  await r.tap('Done');
  await wait(500);
  await r.turn(new Date(2027, 0, 13, 9, 42));
  await r.tap('Done');
  expect(r.has('Pick a time at least 5 minutes from now.')).toBe(true);
  expect(announce).toHaveBeenCalledWith('Pick a time at least 5 minutes from now.');
});

it('B1 no calendar is called empty before it was read: another kind, a read that fails, a read that never ends, an old empty answer', async () => {
  const none = 'No open times in the next 14 days.';
  const never = () => new Promise<string[]>(() => undefined);
  open = (id) => (id === 'kind-1' ? [] : id === 'kind-2' ? Promise.reject(offline) : never());
  const r = await mount();
  expect(r.has(none)).toBe(true);
  await r.again({ kind: { id: 'kind-2', duration_minutes: 60 } });
  expect([r.has(none), r.has('Try again')]).toEqual([false, true]);
  await r.again({ kind: { id: 'kind-3', duration_minutes: 60 } });
  expect([r.has(none), r.has('Try again'), !!r.queryByLabelText('Loading open times')]).toEqual([false, false, true]);
  await r.again({ kind: { id: 'kind-1', duration_minutes: 30 } });
  await wait(1);
  await r.unmount();
  open = never;
  const back = await mount({}, r.client); // the same minute: the saved empty answer is there, the new read runs
  expect([back.has(none), !!back.queryByLabelText('Loading open times')]).toEqual([false, true]);
});

it('B2 the list is read again five times under open wheels: mode, moment and choice stay; the choice then stands', async () => {
  open = () => [jan(14, 13), ...MON];
  const r = await mount({ value: MON[0] });
  expect([r.days(), r.times()]).toEqual([['Tomorrow', '[Mon 18]'], ['[8:00 AM]', '9:00 AM', '10:00 AM']]);
  await r.tap('Pick any other time');
  expect(r.wheels()!.value).toEqual(new Date(MON[0]));
  await r.tap('Done');
  await wait(500);
  await r.turn(new Date(2027, 0, 18, 11, 55)); // passes over 10:00 on the way
  open = () => [jan(14, 13), MON[0]];
  await wait(151_000);
  expect([r.wheels(), onChange.mock.calls, r.times()]).toEqual([expect.objectContaining({ mode: 'time', value: new Date(2027, 0, 18, 11, 55) }), [], ['[8:00 AM]']]);
  await r.tap('Pick any other time'); // the page's words close it: nothing is taken
  expect([r.wheels(), onChange.mock.calls, r.times()]).toEqual([undefined, [], ['[8:00 AM]']]);
});

it('B3 midnight with a chosen time of tomorrow and open wheels: the choice stays, nothing is called empty, the day before is gone', async () => {
  jest.setSystemTime(new Date(2027, 0, 13, 23, 58));
  open = () => [jan(14, 9), jan(14, 10), jan(15, 9)];
  const r = await mount({ value: jan(14, 10) });
  await r.tap('Pick any other time');
  open = () => Promise.reject(offline);
  await wait(3 * 60_000);
  expect(r.has('No open times in the next 14 days.')).toBe(false);
  expect(r.times()).toEqual(['[Thu, Jan 14, 10:00 AM]']);
  expect(r.wheels()!.minimumDate).toEqual(new Date(2027, 0, 14));
  open = () => [jan(14, 9), jan(14, 10), jan(15, 9)];
  await wait(31_000);
  expect([r.days(), r.times()]).toEqual([['[Today]', 'Tomorrow'], ['9:00 AM', '[10:00 AM]']]);
  expect(onChange).not.toHaveBeenCalled();
});

it('B4 the night the clocks go back, by the wheels: the second 1:30 is handed over as the second', async () => {
  jest.setSystemTime(new Date(2027, 10, 6, 20));
  open = () => ['2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z', '2027-11-07T15:00:00.000Z'];
  const r = await mount();
  expect([r.days(), r.times()]).toEqual([['[Tomorrow]'], ['1:30 AM EDT', '1:30 AM EST', '10:00 AM']]);
  await r.tap('1:30 AM EST');
  await r.tap('Pick any other time');
  await r.tap('Done');
  await wait(500);
  await r.tap('Done');
  expect(onChange.mock.calls).toEqual([['2027-11-07T06:30:00.000Z'], ['2027-11-07T06:30:00.000Z']]);
});

it('B5 the wheels in place of the calendar under 360, turned over a month\u2019s end; each turn is only a turn', async () => {
  phone(320, 1);
  open = () => [jan(29, 9)].slice(0, 0);
  const r = await mount();
  await r.tap('Pick any other time');
  for (const d of [new Date(2027, 0, 31, 10), new Date(2027, 1, 28, 10), new Date(2027, 2, 28, 10), new Date(2027, 2, 14, 10)]) await r.turn(d);
  await r.tap('Done');
  expect(r.wheels()).toMatchObject({ mode: 'time', value: new Date(2027, 2, 14, 10) });
  await wait(500);
  for (const h of [11, 0, 1, 13]) await r.turn(new Date(2027, 2, 14, h, 30));
  expect(onChange).not.toHaveBeenCalled();
  await r.tap('Done');
  expect([onChange.mock.calls, r.times()]).toEqual([[[new Date(2027, 2, 14, 13, 30).toISOString()]], ['[Sun, Mar 14, 1:30 PM]']]);
});

it('B6 a start of the server without milliseconds stays that text and is one chip', async () => {
  open = () => ['2027-01-14T18:00:00Z'];
  const r = await mount({ value: '2027-01-14T18:00:00.000Z' });
  expect(r.times()).toEqual(['[1:00 PM]']);
  await r.tap('1:00 PM');
  expect(onChange.mock.calls).toEqual([['2027-01-14T18:00:00Z']]);
});

it('B7 the group of radio buttons holds every radio button of the choice', async () => {
  open = () => [jan(14, 13)];
  const r = await mount({ value: jan(26, 7) });
  expect([within(r.getByTestId('time-list')).queryAllByRole('radio').length, r.getAllByRole('radio').length]).toEqual([2, 2]);
});

const at = (r: { toJSON: () => unknown }, size: { width: number; height: number; scale: number; fontScale: number }) => {
  const box = (style: object, inside: unknown) => ({ type: 'View', props: { style }, children: [inside] }) as Part;
  return onPhone([box({ paddingHorizontal: 24 }, box({ padding: 16 }, r.toJSON()))], size);
};
const under = (all: Placed[], x: number, y: number) => all.filter((p) => /^time-(2027|other|more)/.test(String(p.part.props.testID)) && x >= p.x && x <= p.x + p.width && y >= p.y && y <= p.y + p.height).map((p) => String(p.part.props.testID));
const DAY = Array.from({ length: 9 }, (_, i) => jan(14, 8, i * 30));

/** The second tap of a double tap, at the same place of the glass. */
async function twice(r: Awaited<ReturnType<typeof mount>>, word: string, size: ReturnType<typeof phone>) {
  const chip = at(r, size).find((p) => p.part.props.testID === r.getByText(word).parent!.props.testID)!;
  const [x, y] = [chip.x + chip.width / 2, chip.y + chip.height / 2];
  await r.tap(word);
  const hit = under(at(r, size), x, y);
  if (hit.length) await fireEvent.press(r.getByTestId(hit[0]));
  return hit;
}

it('A6 a moment of the wheels stands above: a double tap on a time takes that time', async () => {
  const size = phone(390, 1);
  open = () => DAY;
  const r = await mount({ value: jan(26, 7) });
  await twice(r, '9:00 AM', size);
  expect(onChange.mock.calls[onChange.mock.calls.length - 1]).toEqual([jan(14, 9)]);
});

it('A7 a refused start in the row, the page takes it away with the next choice as the body says: a double tap on a time takes that time', async () => {
  const size = phone(390, 1);
  open = () => DAY;
  function Book() {
    const [value, set] = useState<string | null>(DAY[1]);
    const [taken, gone] = useState<string | undefined>(undefined);
    React.useEffect(() => { open = () => DAY.filter((s) => s !== DAY[1]); gone(DAY[1]); }, []);
    return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 30 }} value={value} taken={taken} onChange={(s) => { onChange(s); set(s); gone(undefined); }} />;
  }
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(client);
  open = () => DAY;
  const r = await render(<QueryClientProvider client={client}><Book /></QueryClientProvider>);
  await wait(31_000);
  await wait(31_000);
  expect(r.getByLabelText('8:30 AM, just taken')).toBeTruthy();
  await twice({ ...r, tap: (w: string) => fireEvent.press(r.getByText(w)) } as never, '9:00 AM', size);
  expect(onChange.mock.calls[onChange.mock.calls.length - 1]).toEqual([DAY[2]]);
});

it('E1 the row Time opens with a time that stands: while the list is read nothing comes that goes again', async () => {
  let answer: (s: string[]) => void = () => undefined;
  open = () => new Promise<string[]>((done) => { answer = done; });
  const r = await mount({ value: DAY[2], clientZone: 'Asia/Tokyo', clientName: 'Jordan' });
  expect(!!r.queryByLabelText('Loading open times')).toBe(true);
  const before = r.times();
  await act(async () => { answer(DAY); await jest.advanceTimersByTimeAsync(0); });
  expect(r.times()[2]).toBe('[9:00 AM]');
  expect(before).toEqual([]);
});

it.each([320, 375, 390].flatMap((w) => [1, 1.3, 2].map((t) => [w, t] as const)))('C1 %i wide, text at %d: the hour that comes twice, a refused moment, the sentence: whole and inside the card', async (width, fontScale) => {
  const size = phone(width, fontScale);
  jest.setSystemTime(new Date(2027, 10, 6, 20));
  open = () => ['2027-11-07T05:30:00.000Z', '2027-11-07T06:30:00.000Z', '2027-11-07T15:00:00.000Z', '2027-11-07T15:30:00.000Z'];
  const r = await mount({ taken: new Date(2027, 10, 24, 10).toISOString(), value: '2027-11-07T15:00:00.000Z', clientZone: 'Asia/Tokyo', clientName: 'Maximiliana' });
  await r.tap('Pick any other time');
  await r.turn(new Date(2027, 10, 6, 10));
  await r.tap('Done');
  await wait(500);
  await r.turn(new Date(2027, 10, 6, 20));
  await r.tap('Done');
  expect(r.has('Pick a time at least 5 minutes from now.')).toBe(true);
  const all = at(r, size);
  const role = (p: Placed) => String(p.part.props.accessibilityRole);
  const out = all.filter((p) => ['radio', 'button'].includes(role(p))).map((p) => [String(p.part.props.testID), Math.round(p.x), Math.round(p.width), Math.round(p.height)]);
  console.log(JSON.stringify({ width, fontScale, out }));
  expect(all.filter((p) => ['radio', 'button'].includes(role(p)) && (Math.min(p.width, p.height) < 43.9 || p.x < 39.9 || p.x + p.width > width - 39.9)).map((p) => p.part.props.testID)).toEqual([]);
});
