/**
 * LS-1145 round 1: attacks on the road from the Calendar to a booked session (BOOK-PICK-M), through the real
 * ClientNavigator. Same stand-ins as bookPickFromCalendar.test.tsx: only the network is not real.
 * The cases named C1 and C2 are red at the reviewed head; the others are green and pin what no test held.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Text } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, type NavigationState, type ParamListBase } from '@react-navigation/native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';

jest.mock('../../config/featureFlags', () => ({
  featureFlags: { clientCalendar: true, clientCalendarV2: true, communityTab: true, youTabV2: true, romanChat: false },
}));
jest.mock('../../entitlements/EntitlementProvider', () => ({
  useEntitlement: () => ({ entitlementActive: true, confirmedActive: true, status: 'active' }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
const mockUser = { id: 'client-1', role: 'client', coach_id: 'coach-1', profile: {} };
jest.mock('../../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser }));
jest.mock('../../hooks/useAiWithdrawalDrain', () => ({ useAiWithdrawalDrain: () => {} }));
jest.mock('../../hooks/useCommunity', () => ({ useCommunityBadge: () => ({ total: 0 }) }));
jest.mock('../../hooks/useReducedMotion', () => ({ useReducedMotion: () => true }));
jest.mock('../../components/coachless/JoinCoachState', () => ({ useClientNeedsCoach: () => false }));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../components/tutorial/TutorialHost', () => ({ children }: { children: React.ReactNode }) => children);
jest.mock('../../components/community/CommunityTermsGate', () => ({ withCommunityTerms: (screen: unknown) => screen }));
jest.mock('../../components/community/UnreadBadge', () => () => null);
jest.mock('../../entitlements/dunning/UpdateCardScreen', () => function UpdateCard() { return null; });
jest.mock('../../ui/haptics/haptics.service', () => ({
  HapticService: {
    selection: jest.fn(), softImpact: jest.fn(), mediumImpact: jest.fn(),
    heavyImpact: jest.fn(), warning: jest.fn(), success: jest.fn(), error: jest.fn(),
  },
}));
jest.mock('../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: [] })) },
  checkInsApi: { list: jest.fn(async () => ({ data: [] })) },
  workoutApi: { getAll: jest.fn(async () => ({ data: [] })) },
}));
jest.mock('../../api/workoutBuilderApi', () => ({ workoutBuilderApi: { listMyAssignments: jest.fn(async () => []) } }));
jest.mock('../../api/schedulingApi', () => ({
  ...jest.requireActual('../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/Los_Angeles',
  schedulingApi: {
    listMyCoaches: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), listMySessions: jest.fn(),
    getSession: jest.fn(), requestSession: jest.fn(), rescheduleSession: jest.fn(), cancelSession: jest.fn(),
  },
}));

const SRC = path.join(__dirname, '..', '..');
const navSource = fs.readFileSync(path.join(SRC, 'navigation', 'ClientNavigator.tsx'), 'utf8');
for (const match of navSource.matchAll(/^import (?!type\b)[^;]*? from '(\.\.\/screens\/[^']+)'/gm)) {
  if (match[1].includes('/calendar/')) continue;
  const name = match[1].split('/').at(-1) as string;
  jest.doMock(`../${match[1]}`, () => ({ __esModule: true, default: function LeafScreen() { return <Text>{name}</Text>; } }));
}
jest.doMock('../CommunityNavigator', () => ({ __esModule: true, default: function Community() { return null; } }));
const ClientNavigator = require('../ClientNavigator').default;
const { schedulingApi } = require('../../api/schedulingApi') as typeof import('../../api/schedulingApi');
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;

const SAM = { coach_id: 'coach-1', name: 'Sam Reid', timezone: 'America/Los_Angeles' };
const ALEX = { coach_id: 'coach-2', name: 'Alex Stone', timezone: 'America/Los_Angeles' };
const type = (id: string, name: string, minutes: number, over: object = {}) => ({
  id, coach_id: 'coach-1', name, description: null, duration_minutes: minutes, auto_approve: true,
  default_video_provider: 'manual', archived_at: null, created_at: '', updated_at: '', ...over,
});
const CHECK_IN = type('st-1', 'Check-in call', 30, { description: 'We look at your week.' });
const FORM = type('st-2', 'Form review', 45);
const SLOT = { start_at: '2030-10-07T16:00:00.000Z', end_at: '2030-10-07T16:45:00.000Z' };
const SESSION = {
  id: 'sess-1', coach_id: 'coach-1', client_id: 'client-1', session_type_id: 'st-2', status: 'scheduled', ...SLOT,
  title: 'Form review', client_recap_md: null, video_url: null, cancellable: true, reschedulable: true,
};
const refused = { response: { status: 400, data: { code: 'SESSION_TYPE_UNAVAILABLE' } } };

const PICK = 'Pick what you want to book.';
const NOTHING = 'Your coach has not opened any sessions to book yet.';
const GONE = 'This appointment type is no longer offered.';

/** What each coach offers; a later read answers with the newest value. */
let offers: Record<string, unknown[]>;
beforeEach(() => {
  jest.clearAllMocks();
  offers = { 'coach-1': [CHECK_IN, FORM] };
  api.listMyCoaches.mockResolvedValue([SAM] as never);
  api.listSessionTypes.mockImplementation(async (coachId) => (offers[coachId] ?? []) as never);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/Los_Angeles', generated_at: '', slots: [SLOT] } as never);
  api.listMySessions.mockResolvedValue([]);
  api.getSession.mockResolvedValue(SESSION as never);
  api.requestSession.mockResolvedValue(SESSION as never);
});
const clients: QueryClient[] = [];
afterEach(async () => {
  await cleanup();
  clients.splice(0).forEach((c) => c.clear());
});

const newClient = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  return qc;
};
async function openCalendar(qc = newClient()) {
  const ref = createNavigationContainerRef<ParamListBase>();
  const view = await render(
    <QueryClientProvider client={qc}>
      <NavigationContainer ref={ref}><ClientNavigator /></NavigationContainer>
    </QueryClientProvider>,
  );
  await act(async () => ref.navigate('CalendarTab'));
  const front = () => {
    const root = ref.getRootState();
    const tab = root.routes[root.index];
    return { tab: tab.name, stack: (tab.state as NavigationState | undefined)?.routes.map((r) => r.name) ?? [] };
  };
  return {
    view, ref, front,
    /** The booking page in front; the pages under it stay mounted. */
    page: () => within(view.getAllByTestId('calendar-book').at(-1) as never),
    back: () => act(async () => ref.goBack()),
    /** The Calendar's own button. */
    tapBook: async () => fireEvent.press(await view.findByTestId('week-book')),
  };
}
type Road = Awaited<ReturnType<typeof openCalendar>>;
const slotIn = (road: Road) => waitFor(() => road.page().getByTestId(`calendar-slot-${SLOT.start_at}`));
const choiceIn = (road: Road, name: string) => waitFor(() => road.page().getByRole('button', { name }));

const wait = (ms: number) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });

describe('C1: a send whose answer never came', () => {
  it('C1: Back leads to the Calendar, where the session shows if it was booked, not to a new choice', async () => {
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await fireEvent.press(await slotIn(road));
    api.requestSession.mockRejectedValueOnce({ code: 'ERR_NETWORK', message: 'Network Error' });
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-verify-booking'));
    await road.back();
    expect(road.front().stack).toEqual(['CalendarHome']);
  });
});

describe('C2: the list is up to five minutes old', () => {
  it('C2: nothing to book, then the coach opens sessions: the next visit offers them', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));
    offers['coach-1'] = [CHECK_IN, FORM];
    await fireEvent.press(road.page().getByRole('button', { name: 'See Calendar' }));
    await road.tapBook();
    await wait(100);
    expect(road.page().queryByText(NOTHING)).toBeNull();
    expect(road.page().getByRole('button', { name: 'Form review, 45 minutes' })).toBeTruthy();
  });

  it('C2: one session, then the coach opens a second one: the next visit is a choice', async () => {
    offers['coach-1'] = [CHECK_IN];
    const road = await openCalendar();
    await road.tapBook();
    await slotIn(road);
    await road.back();
    offers['coach-1'] = [CHECK_IN, FORM];
    await road.tapBook();
    await wait(100);
    expect(road.page().queryByText(PICK)).toBeTruthy();
  });
});

describe('green at the head, held by no other test', () => {
  it('one session only, closed by the coach: no longer offered, never "not opened any", then the new one can be booked', async () => {
    offers['coach-1'] = [CHECK_IN];
    const road = await openCalendar();
    api.getOpenSlots.mockImplementationOnce(async () => { offers['coach-1'] = [FORM]; throw refused; });
    await road.tapBook();
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().queryByText(NOTHING)).toBeNull();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-book-done'));
    expect(api.requestSession.mock.calls[0][0]).toMatchObject({ session_type_id: 'st-2' });
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook']);
  });

  it('a push opens a session over the times while the send is on its way: once booked the choice is gone and the session page stays', async () => {
    let answer: (s: unknown) => void = () => undefined;
    api.requestSession.mockImplementation(() => new Promise((resolve) => { answer = resolve; }) as never);
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await act(async () => road.ref.navigate('CalendarTab', { screen: 'CalendarSession', params: { sessionId: 'sess-1' }, initial: false }));
    await act(async () => answer(SESSION));
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook', 'CalendarSession']);
    await road.back();
    expect(road.page().getByTestId('calendar-book-done')).toBeTruthy();
  });

  it.each([['coach-1', 'coach-2'], ['coach-2', 'coach-1']])('two coaches, the list of %s comes and that of %s fails: an error, never "not opened any"; the retry shows both', async (_ok, failed) => {
    api.listMyCoaches.mockResolvedValue([SAM, ALEX] as never);
    offers = { 'coach-1': [CHECK_IN], 'coach-2': [type('st-7', 'Mobility session', 25, { coach_id: 'coach-2' })] };
    api.listSessionTypes.mockImplementation(async (id) => { if (id === failed) throw new Error('Network Error'); return offers[id] as never; });
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByTestId('calendar-book-offline'));
    expect(road.page().queryByText(NOTHING)).toBeNull();
    api.listSessionTypes.mockImplementation(async (id) => offers[id] as never);
    await fireEvent.press(road.page().getByRole('button', { name: 'Refresh open times' }));
    expect(await choiceIn(road, 'Check-in call, 30 minutes')).toBeTruthy();
    expect(await choiceIn(road, 'Mobility session, 25 minutes')).toBeTruthy();
  });
});
