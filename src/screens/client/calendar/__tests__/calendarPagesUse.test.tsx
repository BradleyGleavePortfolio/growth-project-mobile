/**
 * BOOK-C-M round 1: what a hand, an eye and a screen reader meet on booking and the session page once parts of them
 * are pinned to the foot. The look is in calendarStyleC.test.tsx, the behaviour kept from before in calendarScreens.
 */
import React from 'react';
import { AccessibilityInfo, Dimensions, StyleSheet } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { gold, lightTokens } from '../../../../theme/tokens';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../calendar/phoneCalendar', () => ({
  ...jest.requireActual('../../../../calendar/phoneCalendar'),
  addSessionToPhoneCalendar: jest.fn(),
}));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/Los_Angeles',
  schedulingApi: {
    listMyCoaches: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(),
    requestSession: jest.fn(), rescheduleSession: jest.fn(),
  },
}));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn() }),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
  usePreventRemove: jest.fn(),
}));
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn() }));

import { schedulingApi } from '../../../../api/schedulingApi';
import { addSessionToPhoneCalendar, type AddResult } from '../../../../calendar/phoneCalendar';
import * as scheduling from '../../../../hooks/useScheduling';
import CalendarBookScreen from '../CalendarBookScreen';
import CalendarSessionScreen from '../CalendarSessionScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const at = (hour: number) => ({ start_at: `2030-10-07T${hour}:00:00.000Z`, end_at: `2030-10-07T${hour}:30:00.000Z` });
const [NINE, TEN, ELEVEN] = [at(16), at(17), at(18)];
const session = (over: object = {}) => ({
  id: 'sess-1', coach_id: 'coach-1', session_type_id: 'st-1', status: 'scheduled', title: 'Progress review', video_url: null,
  client_recap_md: null, cancellable: true, reschedulable: true, ...ELEVEN, ...over,
});
const nav = { setOptions: jest.fn(), navigate: jest.fn(), popTo: jest.fn() };
const flat = (n: { props: { style?: unknown } }) => (StyleSheet.flatten(n.props.style as never) ?? {}) as Record<string, unknown>;

const clients: QueryClient[] = [];
afterEach(async () => {
  await cleanup();
  clients.splice(0).forEach((c) => c.clear());
  jest.useRealTimers();
});
beforeEach(() => {
  jest.clearAllMocks();
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: 'Sam', timezone: 'America/New_York' }] as never);
  api.listSessionTypes.mockResolvedValue([{
    id: 'st-1', coach_id: 'coach-1', name: 'Progress review', description: null, duration_minutes: 30, auto_approve: true, archived_at: null,
  }] as never);
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/New_York', generated_at: '', slots: [NINE, TEN] } as never);
  api.getSession.mockResolvedValue(session() as never);
  api.requestSession.mockResolvedValue(session(NINE) as never);
  api.rescheduleSession.mockResolvedValue(session(NINE) as never);
});

async function show(Page: unknown, params: object) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  const Any = Page as React.ComponentType<Record<string, unknown>>;
  return render(
    <QueryClientProvider client={qc}>
      <NavigationContext.Provider value={nav as never}>
        <Any navigation={nav} route={{ key: 'k', name: 'n', params }} />
      </NavigationContext.Provider>
    </QueryClientProvider>,
  );
}
type Shown = Awaited<ReturnType<typeof show>>;
const time = (r: Shown, slot = NINE) => r.getByTestId(`calendar-slot-${slot.start_at}`);

/** The booking page with its times, to book or to move a session. */
async function times(page: 'book' | 'move') {
  const r = await show(CalendarBookScreen, { coachId: 'coach-1', sessionTypeId: 'st-1', ...(page === 'move' ? { rescheduleSessionId: 'sess-1' } : null) });
  await waitFor(() => time(r));
  return r;
}
/** The Booked or the Moved page. */
async function finished(page: 'book' | 'move') {
  const r = await times(page);
  await fireEvent.press(time(r));
  await fireEvent.press(r.getByTestId('calendar-submit'));
  await waitFor(() => r.getByTestId('calendar-book-done'));
  return r;
}
const sent = (page: 'book' | 'move') => (page === 'move' ? api.rescheduleSession : api.requestSession);

/** What lies over the whole of the button's block and takes a finger that comes down now. */
const cover = (r: Shown) => r.getByTestId('calendar-book-footer').queryAll((n) => {
  const s = flat(n);
  return s.position === 'absolute' && [s.top, s.right, s.bottom, s.left].every((v) => v === 0) && n.props.onStartShouldSetResponder?.() === true;
});
/** A finger that comes down where the confirm button is, `ms` after the time was tapped. */
async function tapButton(r: Shown, ms: number) {
  await act(async () => { jest.advanceTimersByTime(ms); });
  if (cover(r).length === 0) await fireEvent.press(r.getByTestId('calendar-submit'));
}

describe.each(['book', 'move'] as const)('the confirm button that comes up under the finger: %s', (page) => {
  it.each([0, 150, 300])('the second tap of a double tap on a time, %s ms after the first, only chooses the time', async (ms) => {
    const r = await times(page);
    jest.useFakeTimers();
    await fireEvent.press(time(r));
    await tapButton(r, ms);
    expect(sent(page)).not.toHaveBeenCalled();
    expect(time(r).props.accessibilityState).toMatchObject({ selected: true });
  });

  it('is live again before a person has read the sheet and moved the finger (400 ms)', async () => {
    const r = await times(page);
    jest.useFakeTimers();
    await fireEvent.press(time(r));
    expect(r.getByTestId('calendar-submit').props.accessibilityState).toMatchObject({ disabled: false });
    await tapButton(r, 400);
    expect(sent(page)).toHaveBeenCalledTimes(1);
  });
});

it('after a time was taken the sheet holds only the reason: the button that joins it is covered just the same', async () => {
  api.requestSession.mockRejectedValueOnce({ response: { status: 409, data: { code: 'SLOT_TAKEN' } } });
  const r = await times('book');
  await fireEvent.press(time(r));
  await fireEvent.press(r.getByTestId('calendar-submit'));
  await waitFor(() => r.getByTestId('calendar-book-error'));
  await waitFor(() => expect(r.queryByTestId('calendar-submit')).toBeNull());
  await waitFor(() => expect(cover(r).length).toBe(0)); // nothing left over from the first time chosen
  jest.useFakeTimers();
  await fireEvent.press(time(r, TEN));
  await tapButton(r, 200);
  expect(api.requestSession).toHaveBeenCalledTimes(1);
});

it('with the sheet already up, another time leaves the button live: it did not come up under a finger', async () => {
  const r = await times('book');
  jest.useFakeTimers();
  await fireEvent.press(time(r));
  await act(async () => { jest.advanceTimersByTime(1000); });
  await fireEvent.press(time(r, TEN));
  await tapButton(r, 0);
  expect(api.requestSession).toHaveBeenCalledWith(expect.objectContaining({ start_at: TEN.start_at }));
});

describe('Add to phone calendar, on the page after booking or moving', () => {
  const rows: ['book' | 'move', string, AddResult, RegExp][] = [
    ['book', 'saved', { kind: 'added' }, /^Saved to your phone calendar\./],
    ['book', 'no calendar app', { kind: 'unavailable' }, /^No calendar editor is available on this device\./],
    ['move', 'closed without saving', { kind: 'canceled' }, /^The calendar editor was closed without saving\./],
    ['move', 'failed', { kind: 'error', message: 'The app could not open the phone calendar.' }, /^The app could not open the phone calendar\.$/],
  ];
  it.each(rows)('%s, %s: the answer stands in the pinned foot, over its button, with its icon', async (page, _name, result, words) => {
    jest.mocked(addSessionToPhoneCalendar).mockResolvedValue(result);
    const r = await finished(page);
    const foot = within(r.getByTestId('calendar-book-footer'));
    expect(foot.queryByTestId('calendar-phone-msg')).toBeNull();
    await fireEvent.press(foot.getByTestId('calendar-add-phone'));
    await waitFor(() => r.getByText(words));
    const note = foot.getByTestId('calendar-foot-note');
    expect(within(note).getByTestId('calendar-phone-msg')).toBeTruthy();
    expect(within(note).getByTestId('line-icon', { includeHiddenElements: true })).toBeTruthy();
    const order = r.getByTestId('calendar-book-footer').queryAll((n) => /^calendar-(foot-note|add-phone|book-finish)$/.test(String(n.props.testID)));
    expect(order.map((n) => n.props.testID)).toEqual(['calendar-foot-note', 'calendar-add-phone', 'calendar-book-finish']);
  });

  it('a long answer scrolls inside itself, at most four tenths of the screen, so the buttons stay in view', async () => {
    jest.mocked(addSessionToPhoneCalendar).mockResolvedValue({ kind: 'unavailable' });
    const r = await finished('book');
    await fireEvent.press(r.getByTestId('calendar-add-phone'));
    const note = await waitFor(() => r.getByTestId('calendar-foot-note'));
    expect(flat(note).maxHeight).toBeCloseTo(0.4 * Dimensions.get('window').height, 0);
  });
});

describe.each([['book', 'Booked'], ['move', 'Moved']] as const)('the page after it is done: %s', (page, title) => {
  it('opens at its top, not where the list of times was scrolled to, and the green stays', async () => {
    const r = await times(page);
    const list = r.getByTestId('calendar-book-scroll');
    await fireEvent.press(time(r));
    await fireEvent.press(r.getByTestId('calendar-submit'));
    await waitFor(() => r.getByTestId('calendar-book-done'));
    expect(r.getByTestId('calendar-book-scroll') === list).toBe(false);
    expect(nav.setOptions).toHaveBeenLastCalledWith(expect.objectContaining({ headerStyle: { backgroundColor: lightTokens.surface.masthead } }));
  });

  it('a screen reader starts at its title', async () => {
    const r = await times(page);
    const starts = () => jest.mocked(AccessibilityInfo.sendAccessibilityEvent).mock.calls
      .map(([node, event]) => [(node as unknown as { props: { children: unknown } }).props.children, event]);
    await fireEvent.press(time(r));
    expect(starts()).toEqual([]);
    await fireEvent.press(r.getByTestId('calendar-submit'));
    await waitFor(() => r.getByTestId('calendar-book-done'));
    expect(starts()).toEqual([[title, 'focus']]);
  });
});

describe('what rests while it must not be used', () => {
  it('a booking that must be checked first: the other times and the confirm button rest', async () => {
    api.requestSession.mockRejectedValue(new Error('Network Error'));
    const r = await times('book');
    await fireEvent.press(time(r));
    await fireEvent.press(r.getByTestId('calendar-submit'));
    await waitFor(() => r.getByTestId('calendar-verify-booking'));
    expect(time(r, TEN).props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(time(r, TEN));
    expect(r.getByText('Book 9:00 AM')).toBeTruthy();
    expect(r.getByTestId('calendar-submit').props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('Try again asks once: the page turns to its loading lines while it asks', async () => {
    api.getSession.mockRejectedValueOnce(new Error('Network Error')).mockReturnValue(new Promise(() => undefined));
    const r = await show(CalendarSessionScreen, { sessionId: 'sess-1' });
    await fireEvent.press(await waitFor(() => r.getByTestId('calendar-session-missing-retry')));
    await waitFor(() => r.getByTestId('calendar-session-loading'));
    expect(r.queryByTestId('calendar-session-missing-retry')).toBeNull();
    expect(api.getSession).toHaveBeenCalledTimes(2);
  });

  it('Try again rests if the page still shows it while the session is being read', async () => {
    const refetch = jest.fn();
    const reading = jest.spyOn(scheduling, 'useSession')
      .mockReturnValue({ data: undefined, isLoading: false, isRefetching: true, error: new Error('Network Error'), refetch } as never);
    try {
      const r = await show(CalendarSessionScreen, { sessionId: 'sess-1' });
      const again = await waitFor(() => r.getByTestId('calendar-session-missing-retry'));
      expect(again.props.accessibilityState).toMatchObject({ disabled: true });
      await fireEvent.press(again);
      expect(refetch).not.toHaveBeenCalled();
    } finally {
      reading.mockRestore();
    }
  });

  it('a video session before its window says when Join opens and shows no Join', async () => {
    api.getSession.mockResolvedValue(session({ video_url: 'https://meet.example/room' }) as never);
    const r = await show(CalendarSessionScreen, { sessionId: 'sess-1' });
    await waitFor(() => r.getByTestId('calendar-join-later'));
    expect(r.queryByTestId('calendar-join')).toBeNull();
    expect(r.queryByTestId('calendar-session-footer')).toBeNull();
  });
});

it.each([['scheduled', true], ['requested', false], ['pending_provider', false]])('the dot beside the status, %s: gold only when confirmed', async (status, confirmed) => {
  api.getSession.mockResolvedValue(session({ status }) as never);
  const r = await show(CalendarSessionScreen, { sessionId: 'sess-1' });
  await waitFor(() => r.getByTestId('calendar-session-status'));
  const [dot] = r.getByTestId('calendar-masthead').queryAll((n) => flat(n).width === 8 && flat(n).height === 8);
  expect(flat(dot).backgroundColor).toBe(confirmed ? gold[500] : undefined);
});
