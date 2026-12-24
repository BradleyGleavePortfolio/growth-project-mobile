/** Never committed. */
import React from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render } from '@testing-library/react-native';
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }), usePreventRemove: jest.fn(), useFocusEffect: (e: () => void) => jest.requireActual('react').useEffect(e, [e]) }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('../src/services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../src/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach' }) }));
jest.mock('../src/api/schedulingApi', () => ({ ...jest.requireActual('../src/api/schedulingApi'), resolveClientTimezone: () => 'America/Los_Angeles', schedulingApi: { listMyCoaches: jest.fn(), listSessionTypes: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(), requestSession: jest.fn(), rescheduleSession: jest.fn(), getMyBookingOptions: jest.fn(), updateMyBookingOptions: jest.fn(), getAvailability: jest.fn(), listMyAvailabilityOverrides: jest.fn() } }));
import { schedulingApi } from '../src/api/schedulingApi';
import CalendarBookScreen from '../src/screens/client/calendar/CalendarBookScreen';
import CalendarSessionScreen from '../src/screens/client/calendar/CalendarSessionScreen';
import CoachBookingOptionsScreen from '../src/screens/coach/CoachBookingOptionsScreen';
import CoachHoursScreen from '../src/screens/coach/CoachHoursScreen';
const api = schedulingApi as unknown as Record<string, jest.Mock>;
const H = 3_600_000; const iso = (h: number) => new Date(Date.now() + h * H).toISOString();
const qcs: QueryClient[] = [];
const idle = () => act(async () => { for (let i = 0; i < 6 || qcs.some((q) => q.isFetching() || q.isMutating()); i += 1) await new Promise((d) => setTimeout(d, 0)); });
async function draw(el: React.ReactElement) { const qc = new QueryClient({ defaultOptions: { queries: { retry: false, retryDelay: 1, gcTime: Infinity }, mutations: { retry: false } } }); qcs.push(qc); const v = await render(<QueryClientProvider client={qc}>{el}</QueryClientProvider>); await idle(); return v; }
afterEach(async () => { await cleanup(); qcs.splice(0).forEach((q) => q.clear()); });
const nav = { navigate: jest.fn(), goBack: jest.fn(), popTo: jest.fn(), dispatch: jest.fn() };
const Book = (p: object = {}) => <CalendarBookScreen {...({ navigation: nav, route: { key: 'b', name: 'CalendarBook', params: { coachId: 'coach-1', sessionTypeId: 'st-1', ...p } } } as any)} />;
const Session = () => <CalendarSessionScreen {...({ navigation: nav, route: { key: 's', name: 'CalendarSession', params: { sessionId: 's' } } } as any)} />;
const slots = (cancel: number | undefined, start: string) => api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/Chicago', generated_at: '', slots: [{ start_at: start, end_at: new Date(+new Date(start) + H).toISOString() }], min_notice_minutes: 5, booking_window_days: 30, cancel_notice_hours: cancel });
beforeEach(() => {
  jest.clearAllMocks();
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: 'Sam', timezone: 'America/Chicago' }]);
  api.listSessionTypes.mockResolvedValue([{ id: 'st-1', coach_id: 'coach-1', name: 'Call', description: null, duration_minutes: 60, auto_approve: false, archived_at: null }]);
  api.getAvailability.mockResolvedValue([{ id: 'a', coach_id: 'coach-1', day_of_week: 1, start_minute: 540, end_minute: 1020, session_type_id: null }]);
  api.listMyAvailabilityOverrides.mockResolvedValue([]);
});
it.each([[0, 200], [168, 200], [0, 3], [168, 3]])('%i hours, a start in %i hours: sheet, then the same session', async (cancel, ahead) => {
  const start = iso(ahead); slots(cancel, start);
  const v = await draw(Book()); await fireEvent.press(v.getByTestId(`calendar-slot-${start}`));
  const line = v.getByTestId('calendar-change-rule').props.children;
  const free = cancel === 0 || ahead > cancel;
  expect(line).toBe(cancel === 0 ? 'You can move or cancel until it starts.' : free ? 'You can move or cancel up to 168 hours before it starts.' : 'Changes are locked within 168 hours of the start.');
  await cleanup();
  api.getSession.mockResolvedValue({ id: 's', coach_id: 'coach-1', client_id: 'c', session_type_id: 'st-1', status: 'scheduled', title: 'Call', start_at: start, end_at: iso(ahead + 1), video_url: null, cancellable: free, reschedulable: free, change_locked_at: new Date(+new Date(start) - cancel * H).toISOString() });
  const s = await draw(<Session />);
  expect([!!s.queryByTestId('calendar-cancel'), !!s.queryByText(/Changes are locked within 168 hours of the start\. Message your coach/), !!s.queryByText(/within 0/)]).toEqual([free, !free, false]);
});
it('a move: the sheet has the line and Move, no line on how early', async () => {
  const start = iso(100); slots(24, start); api.getSession.mockResolvedValue({ id: 's', coach_id: 'coach-1', session_type_id: 'st-1', status: 'scheduled', start_at: iso(50), end_at: iso(51), cancellable: true, reschedulable: true });
  const v = await draw(Book({ rescheduleSessionId: 's' })); await fireEvent.press(v.getByTestId(`calendar-slot-${start}`));
  expect([!!v.queryByTestId('calendar-book-ahead'), v.getByTestId('calendar-change-rule').props.children, !!v.getByTestId('calendar-submit')]).toEqual([false, 'You can move or cancel up to 24 hours before it starts.', true]);
});
it('odd numbers a coach may type: spaces, 007, minus, a letter', async () => {
  const o = { coach_id: 'coach-1', min_notice_minutes: 5, booking_window_days: 30, buffer_before_minutes: 0, buffer_after_minutes: 0, daily_max_sessions: null, cancel_notice_hours: 24 };
  api.getMyBookingOptions.mockResolvedValue(o); api.updateMyBookingOptions.mockImplementation(async (i) => ({ ...o, ...i }));
  const v = await draw(<CoachBookingOptionsScreen />); const out: unknown[] = [];
  for (const typed of [' 12 ', '007', '-1', '1e2', '12h']) { api.updateMyBookingOptions.mockClear(); await fireEvent.changeText(v.getByTestId('booking-options-cancel-notice'), typed); await fireEvent.press(v.getByTestId('booking-options-save')); await idle(); out.push([typed, api.updateMyBookingOptions.mock.calls[0]?.[0].cancel_notice_hours ?? null, !!v.queryByTestId('booking-options-error-cancel_notice_hours')]); }
  process.stdout.write(`\nODD ${JSON.stringify(out)}\n`);
  expect(out.every((r) => ((r as any[])[1] === null) === (r as any[])[2])).toBe(true);
});
it('the reader: the note is read before the rules, the row says name, value and that it edits', async () => {
  api.getMyBookingOptions.mockResolvedValue({ coach_id: 'coach-1', min_notice_minutes: 5, booking_window_days: 30, buffer_before_minutes: 0, buffer_after_minutes: 0, daily_max_sessions: null, cancel_notice_hours: 24 }); slots(24, iso(100));
  const v = await draw(<CoachHoursScreen />); const s = JSON.stringify(v.toJSON());
  const at = ['What your clients read when they book', 'Book at least 5 minutes ahead', 'Minimum notice: 5 minutes. Edit', 'Clients can move or cancel: 24 hours before. Edit', 'Open appointment types'].map((w) => s.indexOf(w));
  expect(at.every((n, i) => n > (i ? at[i - 1] : -1))).toBe(true);
});
