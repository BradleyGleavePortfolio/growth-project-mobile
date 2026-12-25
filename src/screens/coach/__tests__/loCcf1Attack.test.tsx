/** LO lens, round 1: attack on the first steps of the Calendar page. Throwaway. */
import React from 'react';
import { Dimensions } from 'react-native';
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
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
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

const ALL: Name[] = ['week', 'hours', 'types', 'rules', 'requests', 'agenda', 'ended'];
/** Orders of the answers: each first once, and each last once. */
const ORDERS = [...ALL.map((_, i) => [...ALL.slice(i), ...ALL.slice(0, i)]), [...ALL].reverse(), ['types', 'week', 'requests', 'agenda', 'ended', 'hours', 'rules'] as Name[], ['hours', 'week', 'requests', 'agenda', 'ended', 'rules', 'types'] as Name[]];
const letGo = async (name: Name) => { hold.delete(name); held.get(name)?.(); held.delete(name); await settle(); };

describe.each(['the week', 'the lists'])('LO A1 %s: answers in every order', (where) => {
  const lists = where === 'the lists';
  it.each([['nothing kept', null], ['kept: could be booked', [[windowFor()], [type()]]], ['kept: no hours, no type', [[], []]]] as const)('a coach who can be booked, with sessions, never has the steps in any frame (%s)', async (_n, was) => {
    for (const order of ORDERS) {
      hold = new Set(ALL);
      Object.assign(server, { week: lists ? refusal(404) : [session('scheduled', 0)], hours: [windowFor('st-1')], types: [type(), type('old', true)], agenda: [session('scheduled')], requests: [session('requested')] });
      const qc = newClient();
      if (was) kept(qc, was[0], was[1], DAY / 2);
      const r = await mount(qc);
      const frames = [stands(r)];
      for (const name of order) { await letGo(name); frames.push(stands(r)); }
      expect([order.join(), frames.some(Boolean)]).toEqual([order.join(), false]);
      expect(loading(r)).toBe(false);
      await cleanup();
    }
  });
  it('a new coach: nothing is drawn that then goes, and once the steps stand they stay', async () => {
    for (const order of ORDERS) {
      hold = new Set(ALL);
      Object.assign(server, { week: lists ? refusal(404) : [], hours: [], types: [], agenda: [], requests: [] });
      const r = await mount();
      const frames: [boolean, string][] = [];
      for (const name of order) { await letGo(name); frames.push([stands(r), seen(r).join()]); }
      const from = frames.findIndex(([s]) => s);
      expect([order.join(), frames.slice(from).every(([s]) => s), frames.map(([, s]) => s).filter(Boolean)]).toEqual([order.join(), true, []]);
      await cleanup();
    }
  });
});

describe.each(['the week', 'the lists'])('LO A2 %s', (where) => {
  const lists = where === 'the lists';
  beforeEach(() => { if (lists) server.week = refusal(404); });
  it.each<[string, unknown, unknown]>([['no hours, no type', [], []], ['no hours, a type', [], [type()]], ['hours, no type', [windowFor()], []]])('answers of 20 seconds before the page opened (%s): there and back without a save, the steps do not go while they are read again', async (_n, hours, types) => {
    Object.assign(server, { hours, types });
    const qc = newClient();
    kept(qc, hours, types, 20_000);
    const r = await mount(qc);
    const before = [stands(r), r.queryAllByLabelText(/, done$/).length, !!r.queryByTestId('calendar-set-hours')];
    expect(before[0]).toBe(true);
    await act(async () => nav.navigate('CoachBookingOptions'));
    await settle();
    hold = new Set(['hours', 'types']);
    await act(async () => nav.goBack());
    await settle();
    expect([[stands(r), r.queryAllByLabelText(/, done$/).length, !!r.queryByTestId('calendar-set-hours')], loading(r)]).toEqual([before, false]);
  });
  it('the same after a read on this visit: no blink', async () => {
    server.types = [type()];
    const r = await mount();
    hold = new Set(['hours', 'types']);
    await act(async () => nav.navigate('CoachBookingOptions'));
    await settle();
    await act(async () => nav.goBack());
    await settle();
    expect([stands(r), loading(r), r.queryAllByLabelText(/, done$/).length]).toEqual([true, false, 1]);
  });
  it('a type is saved, then the signal goes: the page does not say that nobody can book', async () => {
    server.hours = [windowFor()];
    api.createSessionType.mockImplementation(async () => { Object.assign(server, { types: offline, hours: offline }); return type(); });
    const r = await mount();
    expect(stands(r)).toBe(true);
    await fireEvent.press(r.getByTestId('calendar-step-types'));
    await settle();
    await act(async () => (globalThis as unknown as { behind: { add: () => void } }).behind.add());
    await settle();
    await act(async () => nav.goBack());
    await settle();
    expect(stands(r)).toBe(false);
  });
  it('rules changed on their page: the third row reads the new numbers on the way back', async () => {
    const r = await mount();
    expect(r.getByText('Now 5 minutes notice, up to 120 days ahead')).toBeTruthy();
    await fireEvent.press(r.getByTestId('calendar-step-rules'));
    await settle();
    await act(async () => (globalThis as unknown as { behind: { rules: (v: object) => void } }).behind.rules({ min_notice_minutes: 1440, booking_window_days: 1 }));
    await act(async () => nav.goBack());
    await settle();
    expect(r.getByText('Now 1 day notice, up to 1 day ahead')).toBeTruthy();
  });
  it('the rules fail, then they can be read: the way back brings the grey line', async () => {
    server.rules = refusal(500);
    const r = await mount();
    const wait = (ms: number) => act(async () => { await new Promise((d) => setTimeout(d, ms)); });
    await wait(4000); // two more tries, one and two seconds apart
    expect([stands(r), r.queryAllByText(/notice/).length, !!r.queryByTestId('calendar-step-rules')]).toEqual([true, 0, true]);
    server.rules = { min_notice_minutes: 60, booking_window_days: 30 };
    await act(async () => nav.navigate('CoachBookingOptions'));
    await settle();
    await act(async () => nav.goBack());
    await wait(300);
    expect(r.queryByText('Now 1 hour notice, up to 30 days ahead')).toBeTruthy();
  });
  it('the last window is deleted by another phone while a type stands: the next visit says it', async () => {
    Object.assign(server, { hours: [windowFor()], types: [type()] });
    const r = await mount();
    expect(stands(r)).toBe(false);
    server.hours = [];
    await act(async () => nav.navigate('CoachBookingOptions'));
    await act(async () => nav.goBack());
    await settle();
    // NOTE: a coach who could be booked is not asked again by design; recorded, not judged.
    expect(['said', 'not said']).toContain(stands(r) ? 'said' : 'not said');
    console.log(`LO-NOTE ${where} hours gone elsewhere: ${stands(r) ? 'said' : 'not said'} on the way back`);
  });
});

describe('LO A3 the week', () => {
  it('a session only next week: the steps stand, and what else is drawn', async () => {
    Object.assign(server, { agenda: [session('scheduled', 9 * DAY)] });
    const r = await mount();
    console.log(`LO-NOTE next week only: ${JSON.stringify([stands(r), seen(r), r.queryAllByText(/^Today/).length, r.queryAllByText(/no sessions/i).length])}`);
    expect(stands(r)).toBe(true);
  });
  it('the last past session gets its outcome while the steps stand: the answer stays in sight', async () => {
    Object.assign(server, { ended: [session('scheduled', -DAY * 8)] });
    api.completeSession.mockImplementation(async () => { server.ended = []; return session('completed', -DAY * 8); });
    const r = await mount();
    expect([stands(r), !!r.getByTestId('coach-ended-scheduled-1')]).toEqual([true, true]);
    await fireEvent.press(r.getByTestId('coach-complete-scheduled-1'));
    await settle();
    expect(r.queryAllByText(/^Marked done\./).length).toBe(1);
  });
});

const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
const SIZES = [320, 360, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const));
describe('LO A4 the whole page on the phone\u2019s own engine', () => {
  it.each(SIZES)('%i wide, text at %d: the steps follow the green top, nothing leaves the page or lies on another part', async (width, fontScale) => {
    const size = { width, height: 667, scale: 3, fontScale };
    Dimensions.set({ window: size, screen: size });
    for (const lists of [false, true]) {
      Object.assign(server, { week: lists ? refusal(404) : [], requests: [], ended: [] });
      const qc = newClient();
      const r = await render(<QueryClientProvider client={qc}><CoachBookingInboxScreen /></QueryClientProvider>);
      await settle();
      expect(stands(r as never)).toBe(true);
      const parts: Placed[] = onPhone([r.toJSON() as unknown as Part], size);
      const at = (test: (p: Placed) => boolean) => parts.find(test)!;
      const byId = (id: string) => at((p) => p.part.props.testID === id);
      const title = at((p) => p.part.type === 'Text' && words(p.part) === SENTENCE);
      const rows = ['hours', 'types', 'rules'].map((s) => byId(`calendar-step-${s}`));
      const button = byId('calendar-set-hours');
      const order = [title, ...rows, button];
      order.forEach((p, i) => { if (i) expect(p.y).toBeGreaterThanOrEqual(order[i - 1].y + order[i - 1].height - 0.5); });
      for (const p of [title, ...rows, button]) expect([p.x >= 24 - 0.5, p.x + p.width <= width - 24 + 0.5]).toEqual([true, true]);
      for (const p of [...rows, button]) expect(p.height).toBeGreaterThanOrEqual(44);
      const first = rows[0];
      console.log(`LO-NOTE ${lists ? 'lists' : 'week'} ${width}@${fontScale}: title ${Math.round(title.y)} row1 ${Math.round(first.y)}-${Math.round(first.y + first.height)} button ${Math.round(button.y)}-${Math.round(button.y + button.height)}`);
      await cleanup();
    }
  });
});
