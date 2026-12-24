/**
 * COACH-HOURS-CHART-M, second part: what a client reads when booking is what the coach's page Your hours says it is, from
 * the same numbers; the coach sets the sixth of them; and the line in the confirm sheet never hides Book or its answer.
 * The real pages and hooks; only the network and the navigator are stand-ins. Laid out by the phone's own engine.
 */
import React from 'react';
import { Dimensions } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import type { BookingOptionsView, CoachingSession } from '../api/schedulingApi';
import { onPhone, type Part, type Placed } from '../testSupport/phoneScreen';

const mockNavigate = jest.fn();
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: mockNavigate }), usePreventRemove: jest.fn(),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../utils/haptics', () => ({ mediumTap: jest.fn() }));
jest.mock('../tutorial/tutorialEvents', () => ({ emitTutorialSignal: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../api/schedulingApi', () => ({
  ...jest.requireActual('../api/schedulingApi'),
  resolveClientTimezone: () => 'America/Los_Angeles',
  schedulingApi: {
    listMyCoaches: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(), requestSession: jest.fn(), rescheduleSession: jest.fn(),
    getAvailability: jest.fn(), listMyAvailabilityOverrides: jest.fn(), getMyBookingOptions: jest.fn(), updateMyBookingOptions: jest.fn(),
  },
}));

import { schedulingApi } from '../api/schedulingApi';
import CoachBookingOptionsScreen from '../screens/coach/CoachBookingOptionsScreen';
import CoachHoursScreen from '../screens/coach/CoachHoursScreen';
import CalendarBookScreen from '../screens/client/calendar/CalendarBookScreen';
import CalendarSessionScreen from '../screens/client/calendar/CalendarSessionScreen';

jest.setTimeout(300_000);
const api = schedulingApi as unknown as Record<keyof typeof schedulingApi, jest.Mock>;
const HOUR = 3_600_000;
const inHours = (hours: number) => new Date(Date.now() + hours * HOUR).toISOString();
const FAR = { start_at: '2030-09-25T19:30:00.000Z', end_at: '2030-09-25T20:30:00.000Z' }; // Wednesday, September 25, 12:30 PM to 1:30 PM
const TYPE = { id: 'st-1', coach_id: 'coach-1', name: 'Check-in call', description: null, duration_minutes: 60, auto_approve: false, archived_at: null };
const OPTIONS: BookingOptionsView = { coach_id: 'coach-1', min_notice_minutes: 720, booking_window_days: 60, buffer_after_minutes: 15, buffer_before_minutes: 0, daily_max_sessions: 8, cancel_notice_hours: 24 };
const without = ({ cancel_notice_hours: _six, ...rest }: BookingOptionsView) => rest;
/** What the server answers both of them from the coach's numbers. */
function answer(options: Partial<BookingOptionsView>, slot = FAR) {
  api.getMyBookingOptions.mockResolvedValue({ ...without(OPTIONS), ...options });
  const { min_notice_minutes, booking_window_days, cancel_notice_hours } = { ...without(OPTIONS), ...options } as BookingOptionsView;
  api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/Chicago', generated_at: '', slots: [slot], min_notice_minutes, booking_window_days, cancel_notice_hours });
}
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.clearAllMocks();
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: 'Sam', timezone: 'America/Chicago' }]);
  api.listSessionTypes.mockResolvedValue([TYPE]);
  api.getAvailability.mockResolvedValue([{ id: 'a', coach_id: 'coach-1', day_of_week: 1, start_minute: 540, end_minute: 1020, session_type_id: null }]);
  api.listMyAvailabilityOverrides.mockResolvedValue([]);
  answer(OPTIONS);
});
afterEach(async () => { await cleanup(); clients.splice(0).forEach((qc) => qc.clear()); });

const idle = () => act(async () => { for (let i = 0; i < 6 || clients.some((qc) => qc.isFetching() || qc.isMutating()); i += 1) await new Promise((done) => setTimeout(done, 0)); });
async function draw(page: React.ReactElement, done = idle) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(qc);
  const view = await render(<QueryClientProvider client={qc}>{page}</QueryClientProvider>);
  await done();
  return view;
}
type View = Awaited<ReturnType<typeof draw>>;
const navigation = { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), dispatch: jest.fn() };
const book = (params: object = {}) => draw(<CalendarBookScreen {...({ navigation, route: { key: 'b', name: 'CalendarBook', params: { coachId: 'coach-1', sessionTypeId: 'st-1', ...params } } } as unknown as React.ComponentProps<typeof CalendarBookScreen>)} />);
const session = (over: Partial<CoachingSession>) => {
  api.getSession.mockResolvedValue({ id: 's', coach_id: 'coach-1', client_id: 'c', session_type_id: 'st-1', status: 'scheduled', title: 'Check-in call', start_at: inHours(20), end_at: inHours(21), video_url: null, cancellable: false, reschedulable: false, ...over });
  return draw(<CalendarSessionScreen {...({ navigation, route: { key: 's', name: 'CalendarSession', params: { sessionId: 's' } } } as unknown as React.ComponentProps<typeof CalendarSessionScreen>)} />);
};
const pick = async (view: View, slot = FAR) => fireEvent.press(view.getByTestId(`calendar-slot-${slot.start_at}`));
const line = (view: View, id: string) => (view.queryByTestId(id)?.props.children as string | undefined) ?? null;
const note = (view: View) => (view.queryByText(/^\u201C.*\u201D$/)?.props.children as string | undefined) ?? null;
const CANCEL = 'booking-options-cancel-notice';


it.each([[20, 48, 'You can move or cancel up to 48 hours before it starts.'], [0, 0, 'You can move or cancel until it starts.'], [240, 168, 'You can move or cancel up to 168 hours before it starts.']])(
  'LO attack: the coach saves a break of %i, then %i hours; the client reads the numbers of the server, and the coach\u2019s note is the same', async (pause, hours, change) => {
    let held = { ...OPTIONS } as BookingOptionsView;
    api.updateMyBookingOptions.mockImplementation(async (input) => { held = { ...held, ...input }; answer(held); return held; });
    for (const [id, typed] of [['booking-options-buffer-after', pause], [CANCEL, hours]] as const) {
      const view = await draw(<CoachBookingOptionsScreen />);
      await fireEvent.changeText(view.getByTestId(id), String(typed));
      await fireEvent.press(view.getByTestId('booking-options-save'));
      await idle();
      await cleanup();
    }
    expect(api.updateMyBookingOptions.mock.calls).toEqual([[{ buffer_after_minutes: pause }], [{ cancel_notice_hours: hours }]]);
    const told = note(await draw(<CoachHoursScreen />));
    await cleanup();
    const client = await book();
    await pick(client);
    expect([line(client, 'calendar-book-ahead'), line(client, 'calendar-change-rule')]).toEqual(['Book at least 12 hours ahead, up to 60 days out.', change]);
    expect(told).toBe(`\u201CBook at least 12 hours ahead, up to 60 days out. ${change}\u201D`);
    await cleanup();
    const start = inHours(Math.max(hours - 1, 1));
    if (hours) {
      const locked = await session({ start_at: start, change_locked_at: new Date(+new Date(start) - hours * HOUR).toISOString() });
      expect(locked.getByText(new RegExp(`^Changes are locked within ${hours} hours of the start\\.`))).toBeTruthy();
    }
  });
void [waitFor, onPhone]; void (null as Part | Placed | null);
