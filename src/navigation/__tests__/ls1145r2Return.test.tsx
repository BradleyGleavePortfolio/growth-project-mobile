/**
 * LS lens, round 2 of growth-project-mobile#1145. Failing cases for the audit: what the booking page keeps saying after it
 * comes back to the front, and what it offers while a send is on its way. The set-up is that of bookPickFromCalendar.test.tsx.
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

/** What a page was just told is drawn a moment later; a check that something stays must wait for that. */
const drawn = () => act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
/** A call whose answers wait until they are given. */
function held(call: jest.Mock) {
  const waiting: ((v: unknown) => void)[] = [];
  call.mockImplementation(() => new Promise((resolve) => { waiting.push(resolve); }));
  return {
    answer: async (value: unknown) => { await act(async () => waiting.splice(0).forEach((give) => give(value))); await drawn(); },
  };
}
const now = Date.now;
afterEach(() => { Date.now = now; });
/** The clock, moved on and then still. */
const later = (minutes: number) => { const at = Date.now() + minutes * 60_000; Date.now = () => at; };
const listTypes = api.listSessionTypes as unknown as jest.Mock;
const toHome = (road: Road) => act(async () => road.ref.navigate('Home'));
const toCalendar = async (road: Road) => { await act(async () => road.ref.navigate('CalendarTab')); await drawn(); };

const WELCOME = type('st-w', 'First chat', 15, { is_welcome: true });
const marker = (over: object = {}) => ({
  session_type_id: 'st-w', name: 'First chat', duration_minutes: 15, active_session_id: null, active_session_status: null,
  active_session_start_at: null, completed_at: null, ...over,
});
const BOOKED = marker({ active_session_id: 'sess-1', active_session_status: 'scheduled', active_session_start_at: SLOT.start_at });
const BOOKED_WORDS = 'It is booked for Monday, October 7 at 9:00 AM.';

describe('the welcome call after the page comes back to the front', () => {
  const readsThatItIsBooked = async (rows: unknown[]) => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: BOOKED }] as never);
    offers['coach-1'] = rows;
    const road = await openCalendar();
    await road.tapBook();
    if (rows.length > 1) await fireEvent.press(await choiceIn(road, 'First chat, 15 minutes'));
    await waitFor(() => road.page().getByText(BOOKED_WORDS));
    return road;
  };

  it.each([
    ['the only type', [WELCOME]],
    ['picked in the choice', [WELCOME, FORM]],
  ])('%s: the coach cancels it while the client is on Home; an hour later the page does not say that it is booked', async (_name, rows) => {
    const road = await readsThatItIsBooked(rows);
    await toHome(road);
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: marker() }] as never);
    later(60);
    await toCalendar(road);
    await drawn();
    expect(road.page().queryByText(BOOKED_WORDS)).toBeNull();
    await slotIn(road);
  });

  it('the call has been had; Back from its session page: the page does not say that it is booked', async () => {
    const road = await readsThatItIsBooked([WELCOME]);
    await fireEvent.press(road.page().getByRole('button', { name: 'Open the session' }));
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: marker({ completed_at: SLOT.end_at }) }] as never);
    later(60);
    await road.back();
    await drawn();
    await drawn();
    expect(road.page().queryByText(BOOKED_WORDS)).toBeNull();
  });
});

describe('the type closes while its send is on its way', () => {
  it('the page offers nothing else to book until the answer is in, and then says that it is booked', async () => {
    const road = await openCalendar();
    await road.tapBook();
    const row = await choiceIn(road, 'Form review, 45 minutes');
    // A slow line: the times come first, the list of types after the client has sent.
    const list = held(listTypes);
    const send = held(api.requestSession as unknown as jest.Mock);
    await fireEvent.press(row);
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await list.answer([CHECK_IN]);
    expect(api.requestSession).toHaveBeenCalledTimes(1);
    expect(road.page().queryByText(GONE)).toBeNull();
    expect(road.page().queryByRole('button', { name: 'Check-in call, 30 minutes' })).toBeNull();
    await send.answer(SESSION);
    expect(road.page().getByTestId('calendar-book-done')).toBeTruthy();
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook']);
  });
});

describe('a type the server refused, opened again by the coach', () => {
  it('Message your coach, the coach opens it again, back on the Calendar tab: the page does not say that it is gone', async () => {
    offers['coach-1'] = [FORM];
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await slotIn(road));
    api.requestSession.mockImplementationOnce(async () => { offers['coach-1'] = []; throw refused; });
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByText(GONE));
    await fireEvent.press(road.page().getByRole('button', { name: 'Message your coach' }));
    offers['coach-1'] = [FORM];
    later(60);
    await toCalendar(road);
    await drawn();
    expect(road.page().queryByText(GONE)).toBeNull();
  });
});
