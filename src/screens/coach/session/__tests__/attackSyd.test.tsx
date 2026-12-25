/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "Australia/Sydney"}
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

it('attack: a phone in Sydney for a coach in New York reads its own clock', async () => {
  jest.setSystemTime(new Date('2027-01-13T14:41:00Z')); // Thu 1:41 AM in Sydney
  open = () => ['2027-01-13T19:00:00.000Z', '2027-01-14T12:59:00.000Z', '2027-01-14T13:00:00.000Z'];
  const r = await mount({ clientZone: 'America/New_York', clientName: 'Jordan' });
  expect(r.days()).toEqual(['[Today]', 'Tomorrow']);
  expect(r.times()).toEqual(['6:00 AM', '11:59 PM']);
  await r.tap('6:00 AM');
  expect(r.has('Wed 2:00 PM for Jordan')).toBe(true);
});
