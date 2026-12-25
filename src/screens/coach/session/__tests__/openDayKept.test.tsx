/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * TimeChoice: the day a coach is on stays the day of what is picked next. Only the server and the phone's own picker are stand-ins.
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
let open = OPEN;
const onChange = jest.fn();
let client: QueryClient;

beforeEach(() => {
  jest.useFakeTimers({ now: new Date(2027, 0, 13, 9, 41) });
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 };
  Dimensions.set({ window: size, screen: size });
  jest.spyOn(HapticService, 'selection').mockResolvedValue();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  open = OPEN;
  read.mockImplementation(async () => ({ timezone: 'America/New_York', slots: open.map((start_at) => ({ start_at, end_at: start_at })) }));
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(async () => { await cleanup(); client.clear(); jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
function Page({ value: at = null, ...props }: Partial<TimeChoiceProps>) {
  const [value, set] = useState<string | null>(at);
  return <TimeChoice coachId="coach-1" kind={{ id: 'kind-1', duration_minutes: 45 }} value={value} onChange={(start) => { onChange(start); set(start); }} {...props} />;
}
async function mount(props: Partial<TimeChoiceProps>) {
  const r = await render(<QueryClientProvider client={client}><Page {...props} /></QueryClientProvider>);
  await wait();
  return {
    r, tap: (words: string) => fireEvent.press(r.getByText(words)),
    openDay: () => r.queryAllByRole('tab').filter((n) => n.props.accessibilityState.selected).map((n) => within(n).getByText(/./).props.children),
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

it('the choice is opened anew after a refusal, and the server lists that time no more: its day stands open', async () => {
  open = OPEN.filter((start) => start !== jan(19, 9, 45));
  const { openDay } = await mount({ taken: jan(19, 9, 45) });
  expect(openDay()).toEqual(['Tue 19']);
});

it('the choice is opened anew on a moment that was picked by the wheels: its day stands open', async () => {
  const { openDay } = await mount({ value: jan(19, 10) });
  expect(openDay()).toEqual(['Tue 19']);
});
