/** LO lens, round 1: attack on the first steps of the Calendar page. Throwaway. */
import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import type { AvailabilityWindow, CoachCalendar, CoachingSession, SessionType } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: jest.fn() }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: {
    getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getAvailability: jest.fn(), setAvailability: jest.fn(), listSessionTypes: jest.fn(),
    createSessionType: jest.fn(), updateSessionType: jest.fn(), getMyBookingOptions: jest.fn(), completeSession: jest.fn(),
  },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useCreateSessionType } from '../../../hooks/useScheduling';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const SENTENCE = 'Clients can\u2019t book you yet.';
const DAY = 24 * 60 * 60_000;
const windowFor = (session_type_id: string | null = null) => ({ id: 'w', coach_id: 'coach-1', day_of_week: 1, start_minute: 540, end_minute: 1020, session_type_id }) as AvailabilityWindow;
const type = (id = 'st-1', archived = false) => ({ id, coach_id: 'coach-1', name: 'Check-in call', duration_minutes: 30, archived_at: archived ? '2026-12-01T00:00:00Z' : null }) as SessionType;
const session = (status: CoachingSession['status'], from = DAY) => ({
  id: `${status}-1`, coach_id: 'coach-1', client_id: 'client-1', client_name: 'Nina Ortiz', title: 'Check-in call', status, updated_at: '2026-12-01T00:00:00Z',
  start_at: new Date(Date.now() + from).toISOString(), end_at: new Date(Date.now() + from + 30 * 60_000).toISOString(), video_url: null,
}) as CoachingSession;
const refusal = (status: number) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: {} } });
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });

type Name = 'week' | 'hours' | 'types' | 'rules' | 'requests' | 'agenda' | 'ended';
let server: Record<Name, unknown>;
/** Held: the reads named here answer only when let go. */
let held: Map<Name, () => void>;
let hold: Set<Name>;
const give = (name: Name): Promise<never> => {
  const answer = () => (server[name] instanceof Error ? Promise.reject(server[name]) : Promise.resolve(server[name]));
  if (!hold.has(name)) return answer() as Promise<never>;
  return new Promise<void>((go) => { held.set(name, go); }).then(answer) as Promise<never>;
};
const clients: QueryClient[] = [];
const newClient = () => { const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } }); clients.push(qc); return qc; };
const settle = () => act(async () => { for (let i = 0; i < 15; i++) await new Promise((done) => setTimeout(done, 0)); });
const nav = createNavigationContainerRef<ParamListBase>();
const Stack = createNativeStackNavigator();
function Behind() {
  const add = useCreateSessionType();
  const qc = useQueryClient();
  (globalThis as { behind?: object }).behind = { add: () => add.mutate({ name: 'Call', duration_minutes: 30 }), rules: (v: object) => qc.setQueryData(['scheduling', 'bookingOptions'], v) };
  return null;
}
const mount = async (qc = newClient()) => {
  const r = await render(
    <QueryClientProvider client={qc}><NavigationContainer ref={nav}><Stack.Navigator>
      <Stack.Screen name="CoachBookingInbox" component={CoachBookingInboxScreen as never} />
      {['CoachAvailabilityEditor', 'CoachAppointmentTypes', 'CoachBookingOptions'].map((n) => <Stack.Screen key={n} name={n} component={Behind} />)}
    </Stack.Navigator></NavigationContainer></QueryClientProvider>);
  await settle();
  return r;
};
type Rendered = Awaited<ReturnType<typeof mount>>;
const stands = (r: Rendered) => r.queryAllByText(SENTENCE).length === 1;
const loading = (r: Rendered) => r.queryAllByLabelText(/^Loading/).length > 0;
const OTHER = ['No sessions today.', 'No pending requests.', 'No confirmed sessions coming up.', 'No past sessions waiting for an outcome.', 'Your first booking lands here'];
const seen = (r: Rendered) => OTHER.filter((w) => r.queryByText(w));
const kept = (qc: QueryClient, hours: unknown, types: unknown, age: number) => {
  qc.setQueryData(['scheduling', 'availability', 'coach-1'], hours, { updatedAt: Date.now() - age });
  qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1', 'all'], types, { updatedAt: Date.now() - age });
};

beforeEach(() => {
  jest.clearAllMocks();
  held = new Map(); hold = new Set();
  (useCurrentUser as jest.Mock).mockReturnValue({ id: 'coach-1', role: 'coach', email: 'sam@example.com', name: 'Sam Rivera' });
  server = { week: [], hours: [], types: [], rules: { min_notice_minutes: 5, booking_window_days: 120 }, requests: [], agenda: [], ended: [] };
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: '', min_notice_minutes: 5, booking_window_days: 120, sessions: await give('week'), stretches: [], full_days: [] }) as unknown as CoachCalendar);
  api.getAvailability.mockImplementation(() => give('hours'));
  api.listSessionTypes.mockImplementation(() => give('types'));
  api.getMyBookingOptions.mockImplementation(() => give('rules'));
  api.listMySessions.mockImplementation((_n, opts) => give(opts?.scope === 'past' ? 'ended' : opts?.status?.includes('requested') ? 'requests' : 'agenda'));
});
afterEach(async () => { await cleanup(); for (const qc of clients.splice(0)) qc.clear(); });


const next = 9 * DAY;
describe('LO A5 the week, beside the steps', () => {
  it('a request for a later week alone: the card of the waiting request stands under the steps', async () => {
    server.requests = [session('requested', next)];
    const r = await mount();
    expect([stands(r), !!r.queryByTestId('calendar-waiting')]).toEqual([true, true]);
  });
  it('the requests did not load: that is said under the steps', async () => {
    server.requests = refusal(500);
    const r = await mount();
    expect([stands(r), !!r.queryByTestId('coach-requests-error')]).toEqual([true, true]);
  });
  it('the week did not load: no steps, and the page says that the week did not load', async () => {
    server.week = refusal(500);
    const r = await mount();
    expect([stands(r), r.queryAllByText('Your week didn\u2019t load.').length]).toEqual([false, 1]);
  });
  it('a first coach who can be booked: a pull reads hours and types again, and hours that went bring the steps', async () => {
    Object.assign(server, { hours: [windowFor()], types: [type()] });
    const r = await mount();
    expect([stands(r), seen(r)]).toEqual([false, ['No sessions today.', 'Your first booking lands here']]);
    server.hours = [];
    await act(async () => { (r.getByTestId('coach-calendar').props.refreshControl as { props: { onRefresh: () => void } }).props.onRefresh(); });
    await settle();
    expect(stands(r)).toBe(true);
  });
  it('the steps while a pull runs: they stay, and a pull with a dead line keeps what was read on this visit', async () => {
    const r = await mount();
    hold = new Set(['hours', 'types', 'week', 'requests', 'ended', 'rules']);
    const pull = () => act(async () => { (r.getByTestId('coach-calendar').props.refreshControl as { props: { onRefresh: () => void } }).props.onRefresh(); });
    await pull(); await settle();
    expect([stands(r), loading(r)]).toEqual([true, false]);
    for (const n of ['hours', 'types', 'week', 'requests', 'ended', 'rules'] as Name[]) server[n] = offline;
    for (const n of [...hold]) { hold.delete(n); held.get(n)?.(); }
    await settle();
    expect(stands(r)).toBe(true);
  });
  it('the tabs Day and Requests hold no steps, and back on Week they stand again', async () => {
    const r = await mount();
    for (const tab of ['calendar-tab-day', 'calendar-tab-requests']) { await fireEvent.press(r.getByTestId(tab)); await settle(); expect([tab, stands(r)]).toEqual([tab, false]); }
    await fireEvent.press(r.getByTestId('calendar-tab-week')); await settle();
    expect(stands(r)).toBe(true);
  });
});

describe('LO A6 who sees it', () => {
  it.each(['owner', 'student', undefined])('role %s: nothing is asked and nothing is said', async (role) => {
    (useCurrentUser as jest.Mock).mockReturnValue({ id: 'x-1', role, email: 'sam@example.com' });
    server.week = refusal(403);
    const r = await mount();
    expect([stands(r), api.getAvailability.mock.calls.length, api.listSessionTypes.mock.calls.length, api.getMyBookingOptions.mock.calls.length]).toEqual([false, 0, 0, 0]);
  });
  it('a coach of a team is asked only about that coach', async () => {
    (useCurrentUser as jest.Mock).mockReturnValue({ id: 'sub-1', role: 'coach', coach_id: 'head-1', email: 'sam@example.com' });
    const r = await mount();
    expect([stands(r), api.getAvailability.mock.calls.map(([c]) => c), api.listSessionTypes.mock.calls.map(([c]) => c)]).toEqual([true, ['sub-1'], ['sub-1']]);
  });
});
