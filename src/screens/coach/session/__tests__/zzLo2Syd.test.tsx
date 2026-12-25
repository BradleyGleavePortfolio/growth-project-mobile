/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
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


it('D1 a phone in Sydney over its own night of Oct 3, 2027: the tapped day is the day of the calendar, and what is picked', async () => {
  jest.setSystemTime(new Date(2027, 8, 30, 23, 41));
  const on = (month: number, day: number, hour: number) => new Date(2027, month, day, hour).toISOString();
  open = [on(9, 2, 7), on(9, 3, 7), on(9, 4, 7)];
  const p = await mount({ value: on(9, 2, 7) });
  for (const [word, day] of [['Sun 3', 3], ['Mon 4', 4]] as const) {
    await p.tap(word);
    await p.tap('Pick any other time');
    expect(p.wheels().value).toEqual(new Date(2027, 9, day, 7));
    await p.tap('Pick any other time');
  }
  await p.tap('Sun 3');
  await p.tap('Pick any other time');
  await p.tap('Done');
  await wait(500);
  await p.turn(new Date(2027, 9, 3, 10));
  await p.tap('Done');
  expect([onChange.mock.calls, p.openDay()]).toEqual([[[on(9, 3, 10)]], ['Sun 3']]);
});
