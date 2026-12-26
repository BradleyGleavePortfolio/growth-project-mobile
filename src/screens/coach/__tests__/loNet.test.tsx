import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
jest.mock('../../../ui/pickers/PhonePicker', () => ({ bringInSight: jest.fn(), PhonePicker: (props: object) => require('react').createElement(require('react-native').View, props) }));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), patch: jest.fn(), delete: jest.fn() } }));
import api from '../../../services/api';
import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';

const net = api as unknown as Record<'get' | 'post', jest.Mock>;
let list: unknown;
let qc: QueryClient;
beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2026-12-23T15:00:00Z'), advanceTimers: true });
  net.get.mockImplementation(async (url: string) => ({ data: url.includes('availability-overrides') ? list
    : url.includes('open-slots') ? { coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [] }
      : url.endsWith('/availability') ? [{ id: 'a', coach_id: 'coach-1', day_of_week: 1, start_minute: 547, end_minute: 1020, session_type_id: 'type-7' }] : { sessions: [] } }));
  net.post.mockImplementation(async (_url: string, body: { windows?: object[] }) => ({ data: body.windows ? body.windows.map((w, i) => ({ ...w, id: `n${i}`, coach_id: 'coach-1' })) : { id: 'o' } }));
});
afterEach(async () => { await cleanup(); qc.clear(); jest.clearAllMocks(); jest.useRealTimers(); });
const settle = () => act(async () => { await jest.advanceTimersByTimeAsync(80); });
const open = async (page: React.ReactElement) => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  await render(<QueryClientProvider client={qc}>{page}</QueryClientProvider>);
  await settle();
};
const press = async (name: string, n = 0) => { await fireEvent.press(screen.getAllByRole('button', { name })[n]); await settle(); };
const pick = async (name: string, id: string, date: Date, n = 0) => {
  await press(name, n);
  await act(async () => { screen.getByTestId(id).props.onPicked(date); });
  await act(async () => { screen.getByTestId(id).props.onClose(); });
  await settle();
};
const clock = (hour: number, minute = 0) => new Date(2000, 0, 1, hour, minute);

it.each([['a sign-in page', '<html>Sign in</html>'], ['an object', { rows: [] }], ['nothing', null], ['no body', undefined]])('LO-12 %s in the place of the list: Time off stands, says it did not load, adds a day, and reads again', async (_name, bad) => {
  list = bad;
  await open(<CoachTimeOffScreen />);
  expect([screen.getAllByRole('header').length > 0, screen.queryAllByText(/load time off/).length, screen.queryAllByText('No time off planned.').length]).toEqual([true, 1, 0]);
  await press('Add time off');
  expect([net.post.mock.calls, screen.queryAllByText('Time off added: Wed, Dec 23, full day off.').length]).toEqual([[['/scheduling/coach/availability-overrides', { date: '2026-12-23', kind: 'holiday' }]], 1]);
  list = [];
  await press('Refresh time off');
  expect([screen.queryAllByText(/load time off/).length, screen.queryAllByText('No time off planned.').length]).toEqual([0, 1]);
});

it('LO-13 what goes over the network for a part of a day to midnight, with a note', async () => {
  list = [];
  await open(<CoachTimeOffScreen />);
  await pick('Date', 'time-off-picker', new Date(2026, 11, 25, 12));
  await fireEvent(screen.getByTestId('time-off-full-day'), 'valueChange', false);
  await pick('From', 'time-off-picker', clock(13));
  await pick('To', 'time-off-picker', clock(0));
  await fireEvent.changeText(screen.getByLabelText('Note'), ' family ');
  await press('Add time off');
  expect(net.post.mock.calls).toEqual([['/scheduling/coach/availability-overrides', { date: '2026-12-25', kind: 'block', start_time: '13:00', end_time: '24:00', note: 'family' }]]);
});

it('LO-14 what goes over the network for the weekly hours: 9:07 and the type of a window stay, a new one has no type', async () => {
  await open(<CoachAvailabilityEditorScreen route={{ key: 'a', name: 'CoachAvailabilityEditor', params: { coachId: 'coach-1' } }} />);
  await press('Add window', 2);
  await press('Save availability');
  expect(net.post.mock.calls).toEqual([['/scheduling/coaches/coach-1/availability', { windows: [
    { day_of_week: 1, start_minute: 547, end_minute: 1020, session_type_id: 'type-7' }, { day_of_week: 2, start_minute: 540, end_minute: 1020 },
  ] }]]);
  expect(screen.queryAllByText('Saved.')).toHaveLength(1);
});
