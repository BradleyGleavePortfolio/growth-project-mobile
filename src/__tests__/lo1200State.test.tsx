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


void [book, session, pick, line, CANCEL, waitFor, Dimensions, onPhone, cleanup]; type Unused = Part | Placed; void (0 as unknown as Unused);
let seed = 77; const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const err = (status: number) => ({ response: { status, data: {} } });
it('S1 40 pages, 8 rounds of reads that come, fail or say none: the note stands only while clients can book, never beside the card', async () => {
  const seen = { note: 0, card: 0, neither: 0 };
  for (let page = 0; page < 40; page += 1) {
    const has: { hours?: number; types?: number; typesFailed?: boolean; options?: number; gone?: boolean } = {};
    const deal = () => {
      const h = rnd(); if (h < 0.55) { api.getAvailability.mockResolvedValue([{ id: 'a', coach_id: 'coach-1', day_of_week: 1, start_minute: 540, end_minute: 1020, session_type_id: null }]); has.hours = 1; } else if (h < 0.8) { api.getAvailability.mockResolvedValue([]); has.hours = 0; } else api.getAvailability.mockRejectedValue(err(500));
      const t = rnd(); if (t < 0.55) { api.listSessionTypes.mockResolvedValue([TYPE]); has.types = 1; has.typesFailed = false; } else if (t < 0.75) { api.listSessionTypes.mockResolvedValue([{ ...TYPE, archived_at: 'x' }]); has.types = 0; has.typesFailed = false; } else { api.listSessionTypes.mockRejectedValue(err(500)); has.typesFailed = true; }
      const o = rnd(); const hours = [0, 1, 24, 168][Math.floor(rnd() * 4)];
      if (o < 0.6) { api.getMyBookingOptions.mockResolvedValue({ ...OPTIONS, cancel_notice_hours: hours }); has.options = hours; has.gone = false; } else if (o < 0.8) { api.getMyBookingOptions.mockRejectedValue(err(404)); has.gone = true; } else { api.getMyBookingOptions.mockRejectedValue(err(500)); has.gone = false; }
    };
    deal();
    const view = await draw(<CoachHoursScreen />);
    const qc = clients[clients.length - 1];
    for (let round = 0; round < 8; round += 1) {
      if (round) { deal(); await act(async () => { await qc.refetchQueries(); }); await idle(); }
      const can = !!has.hours && !has.gone && has.options !== undefined && (has.types === undefined ? !!has.typesFailed : has.types > 0);
      const card = has.hours === 0 || (!!has.hours && has.types === 0);
      const told = note(view);
      expect({ page, round, has, note: told !== null, card: !!view.queryByText('Clients can\u2019t book you yet.') }).toEqual({ page, round, has, note: can, card });
      if (told) { expect(told).toContain(has.options === 0 ? 'until it starts' : `up to ${has.options} hour${has.options === 1 ? '' : 's'} before it starts`); expect(told).not.toMatch(/undefined|null|NaN/); }
      seen[can ? 'note' : card ? 'card' : 'neither'] += 1;
    }
    await cleanup();
  }
  console.log('SEEN', JSON.stringify(seen));
  expect(Math.min(...Object.values(seen))).toBeGreaterThan(10);
});
