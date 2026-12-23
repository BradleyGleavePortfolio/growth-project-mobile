/**
 * LS round 2 on BOOK-C-M (not for merge as it stands): what still comes up under the second tap of a double tap on Book,
 * and what the cover over the confirm button must be so that it really takes the finger.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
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
}));
jest.mock('../../../../components/StatusBarBand', () => ({ useStatusBarBand: jest.fn() }));

import { schedulingApi } from '../../../../api/schedulingApi';
import CalendarBookScreen from '../CalendarBookScreen';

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
/** What lies over the whole of the button's block and takes a finger that comes down now. */
const cover = (r: Shown) => r.getByTestId('calendar-book-footer').queryAll((n) => {
  const s = flat(n);
  return s.position === 'absolute' && [s.top, s.right, s.bottom, s.left].every((v) => v === 0) && n.props.onStartShouldSetResponder?.() === true;
});
/** A second tap on Book lands in the pinned foot where Book was: what stands there now must be covered, as Book itself is. */
async function secondTapOnFoot(r: Shown, id: string) {
  if (cover(r).length === 0) await fireEvent.press(r.getByTestId(id));
}

it('C1: the connection drops at once; the second tap of a double tap on Book does not leave the page before the reason is read', async () => {
  api.requestSession.mockRejectedValue(new Error('Network Error'));
  const r = await times('book');
  await fireEvent.press(time(r));
  await waitFor(() => expect(cover(r).length).toBe(0)); // a calm first tap on Book
  await fireEvent.press(r.getByTestId('calendar-submit'));
  await waitFor(() => r.getByTestId('calendar-verify-booking'));
  await secondTapOnFoot(r, 'calendar-verify-booking');
  expect(nav.popTo).not.toHaveBeenCalled();
  expect(r.getByTestId('calendar-book-error')).toBeTruthy();
});

it('C1: the reply comes at once; the second tap of a double tap on Book does not press Done on a page not yet read', async () => {
  const r = await times('book');
  await fireEvent.press(time(r));
  await waitFor(() => expect(cover(r).length).toBe(0));
  await fireEvent.press(r.getByTestId('calendar-submit'));
  await waitFor(() => r.getByTestId('calendar-book-done'));
  await secondTapOnFoot(r, 'calendar-book-finish');
  expect(nav.navigate).not.toHaveBeenCalled();
});

it('C2: the cover lies over the button (drawn after it, in the same block) and takes touches', async () => {
  const r = await times('book');
  jest.useFakeTimers();
  await fireEvent.press(time(r));
  const [over] = cover(r);
  const kids = over.parent!.children.filter((n) => typeof n !== 'string');
  expect(kids[kids.length - 1] === over).toBe(true);
  expect(within(over.parent! as never).getByTestId('calendar-submit')).toBeTruthy();
  expect(['none', 'box-none']).not.toContain(over.props.pointerEvents ?? flat(over).pointerEvents);
});
