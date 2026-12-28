import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
/**
 * BOOK-PICK-M: a client picks what to book from the Calendar. With the week calendar on, "Book a session" is the only way
 * to a first booking, and it opened the booking page with no session type: the page said the type was no longer offered
 * and offered nothing. These cases walk the real road: the real ClientNavigator (real tabs, real native stacks) with the
 * switches of the store build, the real week page, booking page and session page; every other page is shallow, as in
 * learnOffDoors.test.tsx. Only the network is a stand-in.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { AppState, Text, type AppStateStatus } from 'react-native';
import { createNavigationContainerRef, NavigationContainer, StackActions, type NavigationState, type ParamListBase } from '@react-navigation/native';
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
const noSignal = { code: 'ERR_NETWORK', message: 'Network Error' };

const PICK = 'Pick what you want to book.';
const NOTHING = 'Your coach has not opened any sessions to book yet.';
const GONE = 'This appointment type is no longer offered.';
const LOADING = 'Loading open times.';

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
const title = (road: Road) => within(road.page().getByTestId('calendar-masthead')).getByRole('header').props.children;

describe('from the Calendar to a booked session', () => {
  it('Book a session, pick a type, pick a time, send: that type is booked with that coach', async () => {
    const road = await openCalendar();
    await road.tapBook();
    await choiceIn(road, 'Check-in call, 30 minutes');
    expect(title(road)).toBe('Book a session');
    expect(road.page().getByText(PICK)).toBeTruthy();
    expect(road.page().getByText('We look at your week.')).toBeTruthy();
    expect(road.page().getByRole('button', { name: 'Check-in call, 30 minutes' }).props.accessibilityHint).toBe('We look at your week.');
    expect(road.page().queryByText(GONE)).toBeNull();
    expect(api.getOpenSlots).not.toHaveBeenCalled();

    await fireEvent.press(road.page().getByRole('button', { name: 'Form review, 45 minutes' }));
    await fireEvent.press(await slotIn(road));
    expect(api.getOpenSlots).toHaveBeenLastCalledWith('coach-1', expect.objectContaining({ sessionTypeId: 'st-2', durationMinutes: 45 }));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-book-done'));
    expect(api.requestSession).toHaveBeenCalledTimes(1);
    expect(api.requestSession.mock.calls[0][0]).toMatchObject({ coach_id: 'coach-1', session_type_id: 'st-2', title: 'Form review', ...SLOT });
  });

  it('Back from the times leads to the choice, and Back from the choice to the Calendar', async () => {
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await slotIn(road);
    expect(road.front()).toEqual({ tab: 'CalendarTab', stack: ['CalendarHome', 'CalendarBook', 'CalendarBook'] });
    await road.back();
    expect(road.page().getByText(PICK)).toBeTruthy();
    expect(road.page().queryByTestId(`calendar-slot-${SLOT.start_at}`)).toBeNull();
    await road.back();
    expect(road.front()).toEqual({ tab: 'CalendarTab', stack: ['CalendarHome'] });
  });

  it('once booked, Back leads to the Calendar as before, not to a choice already made', async () => {
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-book-done'));
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook']);
    await fireEvent.press(road.page().getByTestId('calendar-book-finish'));
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook', 'CalendarSession']);
    await road.back();
    await road.back();
    expect(road.front().stack).toEqual(['CalendarHome']);
  });

  it('two quick taps on one type open its times once', async () => {
    const road = await openCalendar();
    await road.tapBook();
    const row = await choiceIn(road, 'Form review, 45 minutes');
    await act(async () => { row.props.onClick?.({ stopPropagation() {}, preventDefault() {} }); row.props.onClick?.({ stopPropagation() {}, preventDefault() {} }); });
    await slotIn(road);
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook', 'CalendarBook']);
  });
});

describe('what the page shows', () => {
  it('one type only opens its times at once, and Back leads to the Calendar', async () => {
    offers['coach-1'] = [CHECK_IN];
    const road = await openCalendar();
    await road.tapBook();
    await slotIn(road);
    expect(road.page().getByTestId('calendar-type-card')).toBeTruthy();
    expect(road.view.queryByText(PICK)).toBeNull();
    await road.back();
    expect(road.front().stack).toEqual(['CalendarHome']);
  });

  it('an archived type is never offered, and does not count as a second one', async () => {
    offers['coach-1'] = [CHECK_IN, type('st-9', 'Old call', 20, { archived_at: '2026-10-01T00:00:00.000Z' })];
    const road = await openCalendar();
    await road.tapBook();
    await slotIn(road);
    expect(road.page().getByTestId('calendar-type-card')).toBeTruthy();
    expect(road.view.queryByText(/Old call/)).toBeNull();
  });

  it('no type at all: a true sentence, Message your coach and See Calendar', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));
    expect(title(road)).toBe('Book a session');
    expect(road.page().queryByText(GONE)).toBeNull();
    expect(road.page().queryByText(PICK)).toBeNull();
    await fireEvent.press(road.page().getByRole('button', { name: 'See Calendar' }));
    expect(road.front().stack).toEqual(['CalendarHome']);
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Message your coach'));
    expect(road.front()).toMatchObject({ tab: 'CalendarTab', stack: expect.arrayContaining(['CalendarHome', 'Messages']) });
  });

  it('a slow list shows the loading page, never a sentence about what is offered', async () => {
    let answer: (rows: never) => void = () => undefined;
    api.listSessionTypes.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText('Loading open times.'));
    expect(road.page().queryByText(GONE)).toBeNull();
    expect(road.page().queryByText(NOTHING)).toBeNull();
    await act(async () => answer([CHECK_IN, FORM] as never));
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
  });

  it('a failed list shows the error with a retry that works, never a sentence about what is offered', async () => {
    api.listSessionTypes.mockRejectedValue(new Error('Network Error'));
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByTestId('calendar-book-offline'));
    expect(road.page().queryByText(GONE)).toBeNull();
    expect(road.page().queryByText(NOTHING)).toBeNull();
    api.listSessionTypes.mockResolvedValue([CHECK_IN, FORM] as never);
    await fireEvent.press(road.page().getByRole('button', { name: 'Refresh open times' }));
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
  });

  it('a list saved on the phone yesterday with one type waits for the new one before it decides', async () => {
    const qc = newClient();
    qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1'], [CHECK_IN], { updatedAt: Date.now() - 24 * 60 * 60_000 });
    let answer: (rows: never) => void = () => undefined;
    api.listSessionTypes.mockImplementation(() => new Promise((resolve) => { answer = resolve; }));
    const road = await openCalendar(qc);
    await road.tapBook();
    await waitFor(() => road.page().getByText('Loading open times.'));
    expect(road.page().queryByText(PICK)).toBeNull();
    await act(async () => answer([CHECK_IN, FORM] as never));
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
    expect(api.getOpenSlots).not.toHaveBeenCalled();
  });
});

describe('a type that is gone', () => {
  it('closed between the choice and the times: the true sentence, with the choice under it', async () => {
    offers['coach-1'] = [CHECK_IN, FORM, type('st-3', 'Nutrition chat', 20)];
    const road = await openCalendar();
    await road.tapBook();
    const row = await choiceIn(road, 'Form review, 45 minutes');
    offers['coach-1'] = [CHECK_IN, type('st-3', 'Nutrition chat', 20)];
    api.getOpenSlots.mockRejectedValueOnce(refused);
    await fireEvent.press(row);
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().getByText(PICK)).toBeTruthy();
    expect(road.page().queryByRole('button', { name: 'Form review, 45 minutes' })).toBeNull();
    await fireEvent.press(road.page().getByRole('button', { name: 'Nutrition chat, 20 minutes' }));
    await slotIn(road);
    // The choice behind it no longer offers the closed type either.
    await road.back();
    await road.back();
    expect(road.page().getByRole('button', { name: 'Check-in call, 30 minutes' })).toBeTruthy();
    expect(road.page().queryByRole('button', { name: 'Form review, 45 minutes' })).toBeNull();
  });

  it('closed while the client sends: nothing is booked, and the choice stands under the sentence', async () => {
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await fireEvent.press(await slotIn(road));
    offers['coach-1'] = [CHECK_IN];
    api.requestSession.mockRejectedValueOnce(refused);
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().getByRole('button', { name: 'Check-in call, 30 minutes' })).toBeTruthy();
    expect(road.page().queryByTestId('calendar-submit')).toBeNull();
    // The page changed under the client: a screen reader is told.
    expect(road.page().getByTestId('calendar-book-gone').props).toMatchObject({ accessibilityRole: 'alert', accessibilityLiveRegion: 'polite' });
  });

  it('"Pick another time" on an old request whose type is gone: the sentence, then the choice, even of one', async () => {
    offers['coach-1'] = [CHECK_IN];
    const road = await openCalendar();
    await act(async () => road.ref.navigate('CalendarTab', { screen: 'CalendarBook', params: { coachId: 'coach-1', sessionTypeId: 'st-gone' } }));
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().getByRole('button', { name: 'Check-in call, 30 minutes' })).toBeTruthy();
    await fireEvent.press(road.page().getByRole('button', { name: 'Check-in call, 30 minutes' }));
    await slotIn(road);
  });

  it('a type that is gone with nothing else to book keeps the sentence, Message your coach and See Calendar', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await act(async () => road.ref.navigate('CalendarTab', { screen: 'CalendarBook', params: { coachId: 'coach-1', sessionTypeId: 'st-gone' } }));
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().queryByText(NOTHING)).toBeNull();
    expect(road.page().queryByText(PICK)).toBeNull();
    expect(road.page().getByTestId('calendar-fallback-message')).toBeTruthy();
    expect(road.page().getByTestId('calendar-fallback-home')).toBeTruthy();
  });
});

describe('two coaches', () => {
  beforeEach(() => {
    api.listMyCoaches.mockResolvedValue([SAM, ALEX] as never);
    offers = { 'coach-1': [CHECK_IN], 'coach-2': [type('st-7', 'Mobility session', 25, { coach_id: 'coach-2' })] };
  });

  it('the Calendar names no coach, the page shows both by name, and the session is booked with the one picked', async () => {
    const road = await openCalendar();
    await road.tapBook();
    await choiceIn(road, 'Check-in call, 30 minutes');
    expect(road.page().getByRole('header', { name: 'Sam Reid' })).toBeTruthy();
    expect(road.page().getByRole('header', { name: 'Alex Stone' })).toBeTruthy();
    await fireEvent.press(road.page().getByRole('button', { name: 'Mobility session, 25 minutes' }));
    await slotIn(road);
    expect(road.page().getByText('With Alex Stone')).toBeTruthy();
    expect(api.getOpenSlots).toHaveBeenLastCalledWith('coach-2', expect.objectContaining({ sessionTypeId: 'st-7' }));
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-book-done'));
    expect(api.requestSession.mock.calls[0][0]).toMatchObject({ coach_id: 'coach-2', session_type_id: 'st-7' });
  });

  it('only the second coach offers a session: it opens at once, with that coach named', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await slotIn(road);
    expect(road.page().getByText('With Alex Stone')).toBeTruthy();
    expect(api.getOpenSlots).toHaveBeenLastCalledWith('coach-2', expect.objectContaining({ sessionTypeId: 'st-7' }));
  });

  it('with one coach no name is added to the page of times', async () => {
    api.listMyCoaches.mockResolvedValue([SAM] as never);
    const road = await openCalendar();
    await road.tapBook();
    await slotIn(road);
    expect(road.page().queryByText(/^With /)).toBeNull();
  });
});

describe('what stays as it was', () => {
  it('moving a session whose type is gone says so and offers no new booking in its place', async () => {
    const road = await openCalendar();
    await act(async () => road.ref.navigate('CalendarTab', {
      screen: 'CalendarBook', params: { coachId: 'coach-1', sessionTypeId: 'st-gone', rescheduleSessionId: 'sess-1' },
    }));
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().queryByText(PICK)).toBeNull();
    expect(road.page().queryByRole('button', { name: 'Check-in call, 30 minutes' })).toBeNull();
  });

  it('the welcome call with no welcome type keeps its own sentence and its list, picked in place', async () => {
    const road = await openCalendar();
    await act(async () => road.ref.navigate('CalendarTab', { screen: 'CalendarBook', params: { coachId: 'coach-1', welcome: true } }));
    await waitFor(() => road.page().getByText(/^Sam Reid has not opened welcome calls yet\./));
    expect(road.page().queryByText(PICK)).toBeNull();
    const stack = road.front().stack;
    await fireEvent.press(road.page().getByRole('button', { name: 'Form review, 45 minutes' }));
    await slotIn(road);
    expect(road.front().stack).toEqual(stack);
  });
});

/** What a page was just told is drawn a moment later; a check that something stays must wait for that. */
const drawn = () => act(async () => { await new Promise((r) => { setTimeout(r, 20); }); });
/** A call whose answers wait until they are given. */
function held(call: jest.Mock) {
  const waiting: { resolve: (v: unknown) => void; reject: (e: unknown) => void }[] = [];
  call.mockImplementation(() => new Promise((resolve, reject) => { waiting.push({ resolve, reject }); }));
  return {
    answer: async (value: unknown) => { await act(async () => waiting.splice(0).forEach((w) => w.resolve(value))); await drawn(); },
    fail: async (error: unknown) => { await act(async () => waiting.splice(0).forEach((w) => w.reject(error))); await drawn(); },
  };
}
const now = Date.now;
afterEach(() => { Date.now = now; });
/** The clock, moved on and then still. */
const later = (minutes: number) => { const at = Date.now() + minutes * 60_000; Date.now = () => at; };
const listTypes = api.listSessionTypes as unknown as jest.Mock;
const readsOfTypes = () => api.listSessionTypes.mock.calls.length;
const toHome = (road: Road) => act(async () => road.ref.navigate('Home'));
/** The chat stands over the calendar's page (BACK-TO-ORIGIN-M). */
const backFromChat = async (road: Road) => { await act(async () => road.ref.goBack()); await drawn(); };
const toCalendar = async (road: Road) => { await act(async () => road.ref.navigate('CalendarTab')); await drawn(); };

describe('the list of types is read again at each opening and each return', () => {
  it('nothing to book, Message your coach, and an hour later back from the chat: what the coach opened can be picked', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));
    await fireEvent.press(road.page().getByRole('button', { name: 'Message your coach' }));
    expect(road.front()).toMatchObject({ tab: 'CalendarTab', stack: expect.arrayContaining(['Messages']) });
    offers['coach-1'] = [CHECK_IN, FORM];
    later(60);
    await backFromChat(road);
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
    expect(road.page().queryByText(NOTHING)).toBeNull();
  });

  it('nothing to book, See Calendar and Book a session again: what the coach opened can be picked', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));
    offers['coach-1'] = [CHECK_IN, FORM];
    await fireEvent.press(road.page().getByRole('button', { name: 'See Calendar' }));
    await road.tapBook();
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
    expect(road.page().queryByText(NOTHING)).toBeNull();
  });

  it('one type, then the coach opens a second one: the next visit is a choice', async () => {
    offers['coach-1'] = [CHECK_IN];
    const road = await openCalendar();
    await road.tapBook();
    await slotIn(road);
    await road.back();
    offers['coach-1'] = [CHECK_IN, FORM];
    await road.tapBook();
    await waitFor(() => road.page().getByText(PICK));
  });

  it('nothing to book, and the app comes back from the background: what the coach opened can be picked', async () => {
    const listeners = new Set<(s: AppStateStatus) => void>();
    const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
      listeners.add(listener as (s: AppStateStatus) => void);
      return { remove: () => listeners.delete(listener as (s: AppStateStatus) => void) } as never;
    });
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));
    offers['coach-1'] = [CHECK_IN, FORM];
    await act(async () => listeners.forEach((listener) => listener('active')));
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
    spy.mockReset().mockReturnValue({ remove: jest.fn() } as never);
  });

  it('while an empty list is read again the page loads, and says that nothing is open only once that is read', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));
    await fireEvent.press(road.page().getByRole('button', { name: 'See Calendar' }));
    const list = held(listTypes);
    await road.tapBook();
    await waitFor(() => road.page().getByText(LOADING));
    expect(road.page().queryByText(NOTHING)).toBeNull();
    await list.answer([]);
    await waitFor(() => road.page().getByText(NOTHING));

    await toHome(road);
    await toCalendar(road);
    await waitFor(() => road.page().getByText(LOADING));
    expect(road.page().queryByText(NOTHING)).toBeNull();
    // It cannot be read: the error and its retry, not the old sentence.
    await list.fail(noSignal);
    await waitFor(() => road.page().getByTestId('calendar-book-offline'));
    expect(road.page().queryByText(NOTHING)).toBeNull();
    await fireEvent.press(road.page().getByRole('button', { name: 'Refresh open times' }));
    await waitFor(() => road.page().getByText(LOADING));
    await list.answer([CHECK_IN, FORM]);
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
  });

  it('a choice stays on the page while it is read again, takes in what is new, and outlives a read that fails', async () => {
    const qc = newClient();
    const road = await openCalendar(qc);
    await road.tapBook();
    await choiceIn(road, 'Form review, 45 minutes');
    const list = held(listTypes);
    const before = readsOfTypes();
    await toHome(road);
    await toCalendar(road);
    expect(readsOfTypes()).toBe(before + 1);
    expect(road.page().getByRole('button', { name: 'Form review, 45 minutes' })).toBeTruthy();
    expect(road.page().queryByText(LOADING)).toBeNull();
    await list.answer([CHECK_IN, FORM, type('st-3', 'Nutrition chat', 20)]);
    expect(await choiceIn(road, 'Nutrition chat, 20 minutes')).toBeTruthy();

    later(1);
    await toHome(road);
    await toCalendar(road);
    expect(readsOfTypes()).toBe(before + 2);
    await list.fail(noSignal);
    api.listMyCoaches.mockRejectedValue(noSignal);
    await act(async () => { await qc.invalidateQueries({ queryKey: ['scheduling', 'myCoaches'] }); });
    await drawn();
    expect(road.page().getByRole('button', { name: 'Nutrition chat, 20 minutes' })).toBeTruthy();
    expect(road.page().queryByTestId('calendar-book-offline')).toBeNull();
  });

  it('the times open and stay when the list of types cannot be read again', async () => {
    const road = await openCalendar();
    await road.tapBook();
    const row = await choiceIn(road, 'Form review, 45 minutes');
    const before = readsOfTypes();
    listTypes.mockRejectedValue(noSignal);
    await fireEvent.press(row);
    await slotIn(road);
    expect(readsOfTypes()).toBe(before + 1);
    expect(road.page().queryByTestId('calendar-book-offline')).toBeNull();
  });

  it('the choice under "no longer offered" stays while it is read again', async () => {
    const road = await openCalendar();
    await act(async () => road.ref.navigate('CalendarTab', { screen: 'CalendarBook', params: { coachId: 'coach-1', sessionTypeId: 'st-gone' } }));
    await waitFor(() => road.page().getByText(GONE));
    held(listTypes);
    await toHome(road);
    await toCalendar(road);
    expect(road.page().getByRole('button', { name: 'Form review, 45 minutes' })).toBeTruthy();
    expect(road.page().queryByText(LOADING)).toBeNull();
  });

  it('one read for each return, none for a tab tapped to and fro, and none beside one that still runs', async () => {
    const road = await openCalendar();
    await road.tapBook();
    await choiceIn(road, 'Form review, 45 minutes');
    const before = readsOfTypes();
    later(0);
    for (let i = 0; i < 5; i += 1) {
      await toHome(road);
      await toCalendar(road);
    }
    expect(readsOfTypes()).toBe(before + 1);

    held(listTypes);
    for (let i = 2; i < 5; i += 1) {
      later(1);
      await toHome(road);
      await toCalendar(road);
      expect(readsOfTypes()).toBe(before + 2);
    }
  });
});

describe('the welcome call, picked in the choice', () => {
  const WELCOME = type('st-w', 'First chat', 15, { is_welcome: true });
  const marker = (over: object = {}) => ({
    session_type_id: 'st-w', name: 'First chat', duration_minutes: 15, active_session_id: null, active_session_status: null,
    active_session_start_at: null, completed_at: null, ...over,
  });
  const BOOKED = marker({ active_session_id: 'sess-1', active_session_status: 'scheduled', active_session_start_at: SLOT.start_at });
  const BOOKED_WORDS = 'It is booked for Monday, October 7 at 9:00 AM.';

  it('already booked: the page says so before a time is picked, and opens the session', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: BOOKED }] as never);
    offers['coach-1'] = [WELCOME, FORM];
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'First chat, 15 minutes'));
    await waitFor(() => road.page().getByText(BOOKED_WORDS));
    expect(road.page().queryByTestId(`calendar-slot-${SLOT.start_at}`)).toBeNull();
    await fireEvent.press(road.page().getByRole('button', { name: 'Open the session' }));
    expect(road.front().stack.at(-1)).toBe('CalendarSession');
  });

  it('already booked and the only type: the page says so at once', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: BOOKED }] as never);
    offers['coach-1'] = [WELCOME];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(BOOKED_WORDS));
    expect(road.page().queryByTestId(`calendar-slot-${SLOT.start_at}`)).toBeNull();
  });

  it('already had, and the only type the coach offers: its times open, and it can be booked again', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: marker({ completed_at: '2030-09-30T16:15:00.000Z' }) }] as never);
    offers['coach-1'] = [WELCOME];
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await slotIn(road));
    expect(title(road)).toBe('Book a session');
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-book-done'));
    expect(api.requestSession.mock.calls[0][0]).toMatchObject({ coach_id: 'coach-1', session_type_id: 'st-w' });
  });

  it('already had once and booked again: the page says that it is booked', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: { ...BOOKED, completed_at: '2030-09-30T16:15:00.000Z' } }] as never);
    offers['coach-1'] = [WELCOME];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(BOOKED_WORDS));
  });

  it('not booked yet: its own title over the times, and it is booked like any other', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: marker() }] as never);
    offers['coach-1'] = [WELCOME, FORM];
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'First chat, 15 minutes'));
    await fireEvent.press(await slotIn(road));
    expect(title(road)).toBe('Book your welcome call with Sam Reid');
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-book-done'));
    expect(api.requestSession.mock.calls[0][0]).toMatchObject({ coach_id: 'coach-1', session_type_id: 'st-w' });
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook']);
  });

  it('two coaches: each welcome call is its own coach\'s, and any other type keeps the plain title', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: BOOKED }, { ...ALEX, welcome: marker({ session_type_id: 'st-a' }) }] as never);
    // Alex's type has no mark of its own: the list of coaches names it.
    offers = { 'coach-1': [WELCOME, FORM], 'coach-2': [type('st-a', 'Hello call', 20, { coach_id: 'coach-2' })] };
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Hello call, 20 minutes'));
    await slotIn(road);
    expect(title(road)).toBe('Book your welcome call with Alex Stone');
    expect(road.page().queryByText('With Alex Stone')).toBeNull();
    expect(api.getOpenSlots).toHaveBeenLastCalledWith('coach-2', expect.objectContaining({ sessionTypeId: 'st-a' }));
    await road.back();
    await fireEvent.press(await choiceIn(road, 'First chat, 15 minutes'));
    await waitFor(() => road.page().getByText(BOOKED_WORDS));
    expect(title(road)).toBe('Welcome call with Sam Reid');
    await road.back();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await slotIn(road);
    expect(title(road)).toBe('Book a session');
  });

  it('two coaches and one type between them, a welcome call already booked: the page says so at once', async () => {
    api.listMyCoaches.mockResolvedValue([SAM, { ...ALEX, welcome: { ...BOOKED, session_type_id: 'st-a' } }] as never);
    offers = { 'coach-1': [], 'coach-2': [type('st-a', 'Hello call', 20, { coach_id: 'coach-2', is_welcome: true })] };
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(BOOKED_WORDS));
    expect(title(road)).toBe('Welcome call with Alex Stone');
  });

  it('the coach made another type the welcome call a moment ago: the type picked is the type booked', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: marker() }] as never);
    offers['coach-1'] = [type('st-n', 'New hello', 25, { is_welcome: true }), type('st-w', 'First chat', 15, { is_welcome: false })];
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'New hello, 25 minutes'));
    await slotIn(road);
    expect(title(road)).toBe('Book your welcome call with Sam Reid');
    expect(api.getOpenSlots).toHaveBeenLastCalledWith('coach-1', expect.objectContaining({ sessionTypeId: 'st-n' }));
    await road.back();
    await fireEvent.press(await choiceIn(road, 'First chat, 15 minutes'));
    await slotIn(road);
    expect(title(road)).toBe('Book a session');
  });

  it('closed between the choice and the times: the true sentence, with the choice under it', async () => {
    api.listMyCoaches.mockResolvedValue([{ ...SAM, welcome: marker() }] as never);
    offers['coach-1'] = [WELCOME, FORM];
    const road = await openCalendar();
    await road.tapBook();
    const row = await choiceIn(road, 'First chat, 15 minutes');
    api.getOpenSlots.mockImplementationOnce(async () => { offers['coach-1'] = [FORM]; throw refused; });
    await fireEvent.press(row);
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().getByRole('button', { name: 'Form review, 45 minutes' })).toBeTruthy();
    expect(road.page().queryByRole('button', { name: 'First chat, 15 minutes' })).toBeNull();
  });

  describe('when the page comes back to the front', () => {
    const ASKED = { ...BOOKED, active_session_status: 'requested' };
    const ASKED_WORDS = 'You asked for Monday, October 7 at 9:00 AM. Waiting for Sam Reid to confirm.';
    const listCoaches = api.listMyCoaches as unknown as jest.Mock;
    const coachSays = (welcome: object) => listCoaches.mockResolvedValue([{ ...SAM, welcome }]);
    const readsOfCoaches = () => listCoaches.mock.calls.length;
    const reads = async (welcome: object, words: string, rows: unknown[] = [WELCOME]) => {
      coachSays(welcome);
      offers['coach-1'] = rows;
      const road = await openCalendar();
      await road.tapBook();
      if (rows.length > 1) await fireEvent.press(await choiceIn(road, 'First chat, 15 minutes'));
      await waitFor(() => road.page().getByText(words));
      return road;
    };

    it.each([
      ['the only type', [WELCOME]],
      ['picked in the choice', [WELCOME, FORM]],
    ])('%s: the coach cancels it while the client is on Home; an hour later its times can be picked', async (_name, rows) => {
      const road = await reads(BOOKED, BOOKED_WORDS, rows);
      await toHome(road);
      coachSays(marker());
      later(60);
      await toCalendar(road);
      expect(await slotIn(road)).toBeTruthy();
      expect(road.page().queryByText(BOOKED_WORDS)).toBeNull();
    });

    it('the call has been had, and Back from its session page: the page no longer says that it is booked', async () => {
      const road = await reads(BOOKED, BOOKED_WORDS);
      await fireEvent.press(road.page().getByRole('button', { name: 'Open the session' }));
      coachSays(marker({ completed_at: SLOT.end_at }));
      later(60);
      await road.back();
      expect(await slotIn(road)).toBeTruthy();
      expect(road.page().queryByText(BOOKED_WORDS)).toBeNull();
    });

    it('asked for, and the coach says yes while the app is in the background: the page says that it is booked', async () => {
      const listeners = new Set<(s: AppStateStatus) => void>();
      const spy = jest.spyOn(AppState, 'addEventListener').mockImplementation((_event, listener) => {
        listeners.add(listener as (s: AppStateStatus) => void);
        return { remove: () => listeners.delete(listener as (s: AppStateStatus) => void) } as never;
      });
      const road = await reads(ASKED, ASKED_WORDS);
      coachSays(BOOKED);
      await act(async () => listeners.forEach((listener) => listener('active')));
      await waitFor(() => road.page().getByText(BOOKED_WORDS));
      expect(road.page().queryByText(ASKED_WORDS)).toBeNull();
      spy.mockReset().mockReturnValue({ remove: jest.fn() } as never);
    });

    it('asked for, the coach says no; Back to the choice and in again a minute later: its times can be picked', async () => {
      const road = await reads(ASKED, ASKED_WORDS, [WELCOME, FORM]);
      coachSays(marker());
      later(1);
      await road.back();
      await fireEvent.press(await choiceIn(road, 'First chat, 15 minutes'));
      expect(await slotIn(road)).toBeTruthy();
      expect(road.page().queryByText(ASKED_WORDS)).toBeNull();
    });

    it('what it says stays while the coach is read again and when that fails; one read for each return, never two at a time', async () => {
      const road = await reads(BOOKED, BOOKED_WORDS);
      const before = readsOfCoaches();
      later(0);
      for (let i = 0; i < 5; i += 1) {
        await toHome(road);
        await toCalendar(road);
      }
      expect(readsOfCoaches()).toBe(before + 1);
      const answer = held(listCoaches);
      for (let i = 0; i < 3; i += 1) {
        later(1);
        await toHome(road);
        await toCalendar(road);
      }
      expect(readsOfCoaches()).toBe(before + 2);
      expect(road.page().getByText(BOOKED_WORDS)).toBeTruthy();
      await answer.fail(noSignal);
      expect(road.page().getByText(BOOKED_WORDS)).toBeTruthy();
      expect(road.page().queryByTestId('calendar-book-offline')).toBeNull();

      later(1);
      await toHome(road);
      await toCalendar(road);
      expect(readsOfCoaches()).toBe(before + 3);
      await answer.answer([{ ...SAM, welcome: marker() }]);
      expect(await slotIn(road)).toBeTruthy();
    });
  });
});

describe('the coach closes the type while its send is on its way', () => {
  const NUTRITION = type('st-3', 'Nutrition chat', 20);
  const WORDS = 'Bring a short video.';
  /** A slow line: the times come first, the list of types only after the client has sent. */
  const sendsOnASlowLine = async (rows: unknown[] = [CHECK_IN, { ...FORM, description: WORDS }]) => {
    offers['coach-1'] = rows;
    const qc = newClient();
    const road = await openCalendar(qc);
    await road.tapBook();
    const row = await choiceIn(road, 'Form review, 45 minutes');
    const list = held(listTypes);
    const answer = held(api.requestSession as unknown as jest.Mock);
    await fireEvent.press(row);
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    return { road, qc, list, answer };
  };
  const offersNothingElse = (road: Road, sent = 'Form review') => {
    expect(within(road.page().getByTestId('calendar-type-card')).getByText(sent)).toBeTruthy();
    expect(road.page().getByTestId('calendar-submit')).toBeTruthy();
    expect(road.page().queryByText(/no longer offered/)).toBeNull();
    expect(road.page().queryByRole('button', { name: 'Check-in call, 30 minutes' })).toBeNull();
  };

  it('the page offers nothing else until the answer is in, and then says that it is booked, with the coach\'s words', async () => {
    const { road, list, answer } = await sendsOnASlowLine();
    await list.answer([CHECK_IN]);
    offersNothingElse(road);
    await answer.answer(SESSION);
    expect(road.page().getByTestId('calendar-book-done')).toBeTruthy();
    expect(road.page().getByText(WORDS)).toBeTruthy();
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook']);
    expect(api.requestSession).toHaveBeenCalledTimes(1);
  });

  it('the answer never comes: it may be booked, so the page keeps the way to the Calendar and offers nothing else', async () => {
    const { road, list, answer } = await sendsOnASlowLine();
    await list.answer([CHECK_IN]);
    await answer.fail(noSignal);
    offersNothingElse(road);
    expect(road.page().getByTestId('calendar-verify-booking')).toBeTruthy();
  });

  it.each([
    ['the server refuses the type', refused],
    ['someone else took the time', { response: { status: 409, data: { code: 'SLOT_TAKEN' } } }],
  ])('%s: nothing is booked, so now the page says that the type is gone and offers the others', async (_name, error) => {
    const { road, list, answer } = await sendsOnASlowLine();
    await list.answer([CHECK_IN]);
    listTypes.mockResolvedValue([CHECK_IN]);
    await answer.fail(error);
    await waitFor(() => road.page().getByText(GONE));
    expect(road.page().getByRole('button', { name: 'Check-in call, 30 minutes' })).toBeTruthy();
  });

  it('the open times are read again and refuse it first: the page still offers nothing else until the answer is in', async () => {
    const { road, qc, list, answer } = await sendsOnASlowLine();
    await list.answer([CHECK_IN, FORM]);
    api.getOpenSlots.mockRejectedValue(refused);
    await act(async () => { await qc.refetchQueries({ queryKey: ['scheduling', 'openSlots'], type: 'active' }); });
    await drawn();
    offersNothingElse(road);
    await answer.answer(SESSION);
    expect(road.page().getByTestId('calendar-book-done')).toBeTruthy();
  });

  it.each([
    ['the welcome call from its own card', { coachId: 'coach-1', welcome: true }, 'requestSession'],
    ['moving a session', { coachId: 'coach-1', sessionTypeId: 'st-w', rescheduleSessionId: 'sess-1' }, 'rescheduleSession'],
  ] as const)('%s, and another type is the welcome call now: the page stays the same until the answer is in', async (_name, params, call) => {
    offers['coach-1'] = [type('st-w', 'First chat', 15, { is_welcome: true }), NUTRITION];
    api.getSession.mockResolvedValue({ ...SESSION, start_at: '2030-10-06T16:00:00.000Z', end_at: '2030-10-06T16:45:00.000Z' } as never);
    const qc = newClient();
    const road = await openCalendar(qc);
    const answer = held(api[call] as unknown as jest.Mock);
    await act(async () => road.ref.navigate('CalendarTab', { screen: 'CalendarBook', params }));
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    offers['coach-1'] = [{ ...NUTRITION, is_welcome: true }];
    await act(async () => { await qc.refetchQueries({ queryKey: ['scheduling', 'sessionTypes'] }); });
    await drawn();
    offersNothingElse(road, 'First chat');
    expect(road.page().queryByRole('button', { name: 'Nutrition chat, 20 minutes' })).toBeNull();
    expect(api[call]).toHaveBeenCalledTimes(1);
    await answer.answer(SESSION);
    expect(road.page().getByTestId('calendar-book-done')).toBeTruthy();
  });
});

describe('a type the server refused, opened again by the coach', () => {
  it('refused at the send; Message your coach, and an hour later back from the chat: it can be booked', async () => {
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
    await backFromChat(road);
    const slot = await slotIn(road);
    // Nothing of the refusal is left on the page: no sentence, and no time picked before it.
    expect(road.page().queryByText(/no longer offered/)).toBeNull();
    expect(road.page().queryByTestId('calendar-submit')).toBeNull();
    await fireEvent.press(slot);
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
    await waitFor(() => road.page().getByTestId('calendar-book-done'));
    expect(api.requestSession.mock.calls.at(-1)?.[0]).toMatchObject({ session_type_id: 'st-2' });
  });

  it('refused by the open times while they stand; back an hour later: they load again, with no word of the refusal, and so once more', async () => {
    const qc = newClient();
    const road = await openCalendar(qc);
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await slotIn(road);
    for (let i = 0; i < 2; i += 1) {
      api.getOpenSlots.mockImplementationOnce(async () => { offers['coach-1'] = [CHECK_IN]; throw refused; });
      await act(async () => { await qc.refetchQueries({ queryKey: ['scheduling', 'openSlots'], type: 'active' }); });
      await waitFor(() => road.page().getByText(GONE));
      await toHome(road);
      offers['coach-1'] = [CHECK_IN, FORM];
      const times = held(api.getOpenSlots as unknown as jest.Mock);
      later(60);
      await toCalendar(road);
      await waitFor(() => road.page().getByText(LOADING));
      expect(road.page().queryByText(/no longer offered/)).toBeNull();
      await times.answer({ coach_id: 'coach-1', timezone: 'America/Los_Angeles', generated_at: '', slots: [SLOT] });
      expect(await slotIn(road)).toBeTruthy();
    }
  });

  it('refused by the open times in the very moment a newer list still names it: the page settles, and Refresh open times works', async () => {
    const road = await openCalendar();
    await road.tapBook();
    const row = await choiceIn(road, 'Form review, 45 minutes');
    let refuseTimes = () => undefined as void;
    let answerList = () => undefined as void;
    api.getOpenSlots.mockImplementationOnce(() => new Promise((_resolve, reject) => { refuseTimes = () => reject(refused); }));
    listTypes.mockImplementationOnce(() => new Promise((resolve) => { answerList = () => resolve([CHECK_IN, FORM]); }));
    await fireEvent.press(row);
    await drawn();
    await act(async () => {
      refuseTimes();
      for (let i = 0; i < 20; i += 1) await Promise.resolve();
      later(1);
      answerList();
    });
    await drawn();
    await fireEvent.press(await choiceIn(road, 'Refresh open times'));
    expect(await slotIn(road)).toBeTruthy();
  });

  it('a list that names a type the open times go on refusing: the page says that it is gone and does not ask over and over', async () => {
    api.getOpenSlots.mockRejectedValue(refused);
    const road = await openCalendar();
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await waitFor(() => road.page().getByText(GONE));
    for (let i = 0; i < 10; i += 1) await drawn();
    expect(road.page().getByText(GONE)).toBeTruthy();
    expect(api.getOpenSlots.mock.calls.length).toBeLessThanOrEqual(2);
    expect(road.page().getByRole('button', { name: 'Check-in call, 30 minutes' })).toBeTruthy();
  });
});

describe('going back never leads to a second booking', () => {
  const send = async (road: Road) => {
    await road.tapBook();
    await fireEvent.press(await choiceIn(road, 'Form review, 45 minutes'));
    await fireEvent.press(await slotIn(road));
    await fireEvent.press(road.page().getByTestId('calendar-submit'));
  };
  const pushOver = (road: Road) => act(async () => road.ref.navigate('CalendarTab', { screen: 'CalendarSession', params: { sessionId: 'sess-1' }, initial: false }));
  const readsOfSessions = () => api.listMySessions.mock.calls.length;

  it('no answer to the send: Back leads to the Calendar, which reads the sessions again, not to a new choice', async () => {
    const road = await openCalendar();
    api.requestSession.mockRejectedValueOnce(noSignal);
    await send(road);
    await waitFor(() => road.page().getByTestId('calendar-verify-booking'));
    const before = readsOfSessions();
    await road.back();
    expect(road.front().stack).toEqual(['CalendarHome']);
    expect(readsOfSessions()).toBeGreaterThan(before);
  });

  it.each([
    ['Back', (road: Road) => road.back()],
    ['the Calendar tab, tapped again,', (road: Road) => act(async () => road.ref.dispatch(StackActions.popToTop()))],
  ])('%s while the send is on its way leads to the Calendar, which reads the sessions again once it is booked', async (_name, leave) => {
    const road = await openCalendar();
    const answer = held(api.requestSession as unknown as jest.Mock);
    await send(road);
    await leave(road);
    expect(road.front().stack).toEqual(['CalendarHome']);
    const before = readsOfSessions();
    await answer.answer(SESSION);
    await waitFor(() => expect(readsOfSessions()).toBeGreaterThan(before));
    expect(api.requestSession).toHaveBeenCalledTimes(1);
  });

  it('a time someone else took a moment earlier: nothing is booked, and Back still leads to the choice', async () => {
    const road = await openCalendar();
    api.requestSession.mockRejectedValueOnce({ response: { status: 409, data: { code: 'SLOT_TAKEN' } } });
    await send(road);
    await waitFor(() => road.page().getByTestId('calendar-book-error'));
    await road.back();
    expect(road.page().getByText(PICK)).toBeTruthy();
  });

  it.each([
    ['once booked', (send_: ReturnType<typeof held>) => send_.answer(SESSION), 'calendar-book-done'],
    ['with no answer', (send_: ReturnType<typeof held>) => send_.fail(noSignal), 'calendar-verify-booking'],
  ])('a push opens a session over the times while the send is on its way: %s the choice is gone and the session page stays', async (_name, settle, shown) => {
    const road = await openCalendar();
    const answer = held(api.requestSession as unknown as jest.Mock);
    await send(road);
    await pushOver(road);
    await settle(answer);
    expect(road.front().stack).toEqual(['CalendarHome', 'CalendarBook', 'CalendarSession']);
    await road.back();
    expect(road.page().getByTestId(shown)).toBeTruthy();
  });
});

describe('what is said when a list is short or missing', () => {
  it('two coaches, both lists saved yesterday: the page waits for both before it shows what is offered', async () => {
    api.listMyCoaches.mockResolvedValue([SAM, ALEX] as never);
    const qc = newClient();
    const yesterday = { updatedAt: Date.now() - 24 * 60 * 60_000 };
    qc.setQueryData(['scheduling', 'sessionTypes', 'coach-1'], [CHECK_IN], yesterday);
    qc.setQueryData(['scheduling', 'sessionTypes', 'coach-2'], [type('st-7', 'Mobility session', 25, { coach_id: 'coach-2' })], yesterday);
    const slow = held(listTypes);
    const road = await openCalendar(qc);
    await road.tapBook();
    api.listSessionTypes.mockResolvedValue([CHECK_IN, FORM] as never);
    await act(async () => { await qc.refetchQueries({ queryKey: ['scheduling', 'sessionTypes', 'coach-1'] }); });
    await drawn();
    expect(road.page().getByText(LOADING)).toBeTruthy();
    await slow.answer([]);
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
    expect(road.page().queryByText(/Mobility session/)).toBeNull();
  });

  it('one type only, closed by the coach: no longer offered, never that nothing was opened, and the new type can be booked', async () => {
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

  it.each([['coach-1', 'coach-2'], ['coach-2', 'coach-1']])('two coaches, the list of %s comes and that of %s fails: an error, never that nothing was opened; the retry shows both', async (_ok, failed) => {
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
