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
    expect(road.front()).toMatchObject({ tab: 'Home', stack: expect.arrayContaining(['Messages']) });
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

/**
 * LO round 1, B1. "Your coach has not opened any sessions to book yet." is said from a list that is never read again while
 * the page stands: its own "Message your coach" leaves it open on the Calendar tab, the coach opens the first session
 * types, and the client comes back to the same sentence, which is no longer true.
 */
describe('nothing to book, then the coach opens the first sessions', () => {
  const now = Date.now;
  afterEach(() => { Date.now = now; });
  const later = (minutes: number) => { const at = now() + minutes * 60_000; Date.now = () => at; };

  it('B1: an hour later, back on the Calendar tab after Message your coach, the client can pick', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));
    await fireEvent.press(road.page().getByRole('button', { name: 'Message your coach' }));
    expect(road.front().tab).toBe('Home');

    offers['coach-1'] = [CHECK_IN, FORM];
    later(60);
    await act(async () => road.ref.navigate('CalendarTab'));
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
    expect(road.page().queryByText(NOTHING)).toBeNull();
  });

  it('B1: three minutes later, See Calendar and Book a session again, the client can pick', async () => {
    offers['coach-1'] = [];
    const road = await openCalendar();
    await road.tapBook();
    await waitFor(() => road.page().getByText(NOTHING));

    offers['coach-1'] = [CHECK_IN, FORM];
    later(3);
    await fireEvent.press(road.page().getByRole('button', { name: 'See Calendar' }));
    await road.tapBook();
    expect(await choiceIn(road, 'Form review, 45 minutes')).toBeTruthy();
    expect(road.page().queryByText(NOTHING)).toBeNull();
  });
});
