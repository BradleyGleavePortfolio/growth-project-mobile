/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 */
import React, { useState } from 'react';
import { AccessibilityInfo, Dimensions } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) => {
  const size = props.display === 'inline' ? { width: 343, height: 380 } : { width: 330, height: 216 };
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
const OPEN = [jan(13, 10), jan(14, 13), jan(15, 9), jan(15, 10), jan(18, 9)];
let open: () => string[] | Promise<string[]> = () => OPEN;
const onChange = jest.fn();
let client: QueryClient;
const phone = (width: number, fontScale: number, height = 667) => { const size = { width, height, scale: 2, fontScale }; Dimensions.set({ window: size, screen: size }); return size; };

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 13, 9, 41) });
  phone(390, 1);
  jest.spyOn(HapticService, 'selection').mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  open = () => OPEN;
  read.mockImplementation(async () => ({ timezone: 'America/New_York', slots: (await open()).map((start_at) => ({ start_at, end_at: start_at })) }));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });
const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
function Page({ value: at = null, ...props }: Partial<TimeChoiceProps>) {
  const [value, set] = useState<string | null>(at);
  return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 30 }} value={value} onChange={(start) => { onChange(start); set(start); }} {...props} />;
}
const page = (props: Partial<TimeChoiceProps>) => <QueryClientProvider client={client}><Page {...props} /></QueryClientProvider>;
async function mount(props: Partial<TimeChoiceProps> = {}) {
  const r = await render(page(props));
  await wait();
  const words = (n: Parameters<typeof within>[0]) => within(n).getByText(/./).props.children as string;
  return {
    r, tap: (w: string) => fireEvent.press(r.getByText(w)),
    days: () => r.queryAllByRole('tab').map((n) => (n.props.accessibilityState.selected ? `[${words(n)}]` : words(n))),
    times: () => r.queryAllByRole('radio').map((n) => (n.props.accessibilityState.checked ? `[${words(n)}]` : n.props.accessibilityState.disabled ? `-${words(n)}-` : words(n))),
    wheels: () => r.queryByTestId('time-wheels')?.props as { mode: string; value: Date; onValueChange: (e: object, d: Date) => void } | undefined,
  };
}

it('A1 two taps from the opened row to Friday at 10, and the page gets that very start', async () => {
  const p = await mount();
  await p.tap('Fri 15');
  await p.tap('10:00 AM');
  expect([onChange.mock.calls, p.times()]).toEqual([[[jan(15, 10)]], ['9:00 AM', '[10:00 AM]']]);
});

it('A2 the list is the same for 16 minutes: a time that has come nearer than five minutes is not given to the page', async () => {
  const p = await mount();
  expect(p.days()[0]).toBe('[Today]');
  await wait(16 * 60_000); // 9:57
  const chip = p.r.queryByText('10:00 AM');
  if (chip) await fireEvent.press(chip);
  expect(onChange).not.toHaveBeenCalled();
});

it('A3 a moment picked with the wheels on Friday that a later read lists stays in sight as chosen', async () => {
  const p = await mount();
  await p.tap('Pick any other time');
  await act(async () => p.wheels()!.onValueChange({}, new Date(2027, 0, 15, 11)));
  await p.tap('Done');
  await wait(500);
  await act(async () => p.wheels()!.onValueChange({}, new Date(2027, 0, 15, 11)));
  await p.tap('Done');
  expect([onChange.mock.calls, p.times()[0]]).toEqual([[[jan(15, 11)]], '[Fri, Jan 15, 11:00 AM]']);
  open = () => [...OPEN, jan(15, 11)];
  await wait(31_000);
  expect(p.times().filter((t) => t.startsWith('['))).toHaveLength(1);
});

it('A4 opened again within the minute the kept list stands at once; the read after it takes a time away', async () => {
  const first = await mount();
  await first.r.unmount();
  open = () => OPEN.filter((t) => t !== jan(15, 10));
  const again = await render(page({ value: jan(15, 10) }));
  expect(again.queryByLabelText('Loading open times')).toBeNull();
  await wait();
  expect(again.getByRole('radio', { name: '10:00 AM' }).props.accessibilityState).toMatchObject({ checked: true });
});

it('A5 another kind while Friday is open keeps Friday; the time that is not in it stands above as chosen', async () => {
  const p = await mount();
  await p.tap('Fri 15');
  await p.tap('10:00 AM');
  open = () => [jan(14, 8), jan(15, 8), jan(15, 9)];
  await p.r.rerender(page({ kind: { id: 'kind-2', duration_minutes: 60 } }));
  await wait();
  expect([p.days(), p.times()]).toEqual([['Tomorrow', '[Fri 15]'], ['[Fri, Jan 15, 10:00 AM]', '8:00 AM', '9:00 AM']]);
});

it('A6 the first moment is refused, the next one is too: only what stands as taken is dim, and the last choice is what the page has', async () => {
  const p = await mount({ value: jan(15, 9) });
  await p.r.rerender(page({ taken: jan(15, 9) }));
  await wait();
  expect(p.times()).toEqual(['-9:00 AM-', '10:00 AM']);
  await p.tap('10:00 AM');
  await p.r.rerender(page({ taken: jan(15, 10) }));
  await wait();
  expect([p.times(), onChange.mock.calls]).toEqual([['9:00 AM', '-10:00 AM-'], [[jan(15, 10)]]]);
});

it('A7 the same moment written in another way by the server is one chip, not two', async () => {
  const p = await mount({ value: '2027-01-15T10:00:00-05:00', taken: jan(15, 10) });
  expect(p.times()).toEqual(['9:00 AM', '-10:00 AM-']);
});

it('A8 three failed reads, then a list: the sentence goes, the times stand', async () => {
  open = () => Promise.reject(new Error('x'));
  const p = await mount();
  await wait(61_000);
  expect(p.r.queryByText('Open times could not load. Try again in a moment.')).not.toBeNull();
  open = () => OPEN;
  await wait(31_000);
  expect([p.days()[0], p.r.queryByText('Open times could not load. Try again in a moment.')]).toEqual(['[Today]', null]);
});

const box = (style: object, inside: unknown) => ({ type: 'View', props: { style }, children: [inside] }) as Part;
it.each([320, 359, 360, 375, 390].flatMap((w) => [1, 1.118, 1.235, 1.353, 1.643, 1.941, 2.353, 3.119].map((t) => [w, t] as const)))('A9 %i wide at %d: no time is broken, the night with the hour that comes twice too', async (width, fontScale) => {
  const size = phone(width, fontScale);
  jest.setSystemTime(new Date(2027, 10, 6, 12));
  open = () => ['2027-11-07T05:30:00Z', '2027-11-07T06:30:00Z', '2027-11-07T15:00:00Z', '2027-11-07T15:30:00Z', '2027-11-07T17:00:00Z'];
  const p = await mount();
  await p.tap('Pick any other time');
  const all = onPhone([box({ paddingHorizontal: 24 }, box({ padding: 16 }, p.r.toJSON()))], size);
  const role = (x: Placed) => String(x.part.props.accessibilityRole);
  const times = all.filter((x) => /^time-2027/.test(String(x.part.props.testID)));
  const lines = times.map((x) => Math.round((x.height - 18) / (20 * fontScale)));
  const one = (n: number) => Math.max(1, n);
  // "10:00 AM" on one line; "1:30 AM EDT" on one, or its zone on a second.
  expect([lines.slice(2).map(one), lines.slice(0, 2).map(one).every((n) => n <= 2)]).toEqual([[1, 1, 1], true]);
  expect(times.filter((x) => x.x + x.width > width - 39.9 || x.height < 43.9)).toEqual([]);
  const find = (id: string) => all.find((x) => x.part.props.testID === id)!;
  const [tapped, wheels, done] = ['time-other', 'time-wheels', 'time-wheels-done'].map(find);
  expect(wheels.width).toBeLessThanOrEqual(width - 80 + 0.1);
  if (width === 375 && fontScale <= 1.35) expect(done.y + done.height - tapped.y).toBeLessThanOrEqual(667 - 64 - 64 - 24); // iPhone SE: clock and bar 64, tab bar 64
  expect(role(done)).toBe('button');
});
