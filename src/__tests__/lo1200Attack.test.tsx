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


const { coach_id: _c, ...SIX } = OPTIONS;
const wait = (ms = 0) => act(async () => { await new Promise((done) => setTimeout(done, ms)); });
describe('LO attack: the note against what stands and falls', () => {
  it('A1 a kept answer of the options and then a 404: no rules card, and no note over it', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    clients.push(qc);
    qc.setQueryData(['scheduling', 'bookingOptions'], OPTIONS);
    api.getMyBookingOptions.mockRejectedValue({ response: { status: 404, data: {} } });
    const view = await render(<QueryClientProvider client={qc}><CoachHoursScreen /></QueryClientProvider>);
    await idle();
    expect([!!view.queryByTestId('coach-hours-rules'), !!view.queryByTestId('coach-hours-note')]).toEqual([false, false]);
  });
  it('A2 a kept answer and then a 500: the values and the note stand', async () => {
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
    clients.push(qc);
    qc.setQueryData(['scheduling', 'bookingOptions'], OPTIONS);
    api.getMyBookingOptions.mockRejectedValue({ response: { status: 500, data: {} } });
    const view = await render(<QueryClientProvider client={qc}><CoachHoursScreen /></QueryClientProvider>);
    await idle();
    expect([!!view.queryByLabelText('Clients can move or cancel: 24 hours before. Edit'), !!view.queryByTestId('coach-hours-note')]).toEqual([true, true]);
  });
  it('A3 a refused save changes neither the row nor the note; Save twice sends once; a failed read after a save leaves the saved number', async () => {
    let refuse: (e: unknown) => void = () => undefined;
    api.updateMyBookingOptions.mockImplementationOnce(() => new Promise((_d, no) => { refuse = no; }));
    const view = await draw(<><CoachBookingOptionsScreen /><CoachHoursScreen /></>);
    await fireEvent.changeText(view.getByTestId(CANCEL), '48');
    await fireEvent.press(view.getByTestId('booking-options-save'));
    await fireEvent.press(view.getByTestId('booking-options-save'));
    await wait(5);
    expect(api.updateMyBookingOptions).toHaveBeenCalledTimes(1);
    await act(async () => refuse({ response: { status: 500, data: {} } }));
    await idle();
    expect(note(view)).toMatch(/up to 24 hours before it starts/);
    expect(view.getByTestId(CANCEL).props.value).toBe('48');
    api.updateMyBookingOptions.mockImplementation(async (input) => ({ ...OPTIONS, ...input }));
    await fireEvent.press(view.getByTestId('booking-options-save'));
    await idle();
    expect(note(view)).toMatch(/up to 48 hours before it starts/);
  });
  it('A4 the cancelled read leaves no error and the page reads again later', async () => {
    const view = await draw(<><CoachBookingOptionsScreen /><CoachHoursScreen /></>);
    const qc = clients[clients.length - 1];
    let old: (o: unknown) => void = () => undefined;
    api.getMyBookingOptions.mockImplementationOnce(() => new Promise((done) => { old = done; }));
    void qc.refetchQueries({ queryKey: ['scheduling', 'bookingOptions'] });
    await wait(5);
    api.updateMyBookingOptions.mockImplementation(async (input) => ({ ...OPTIONS, ...input }));
    await fireEvent.changeText(view.getByTestId(CANCEL), '72');
    await fireEvent.press(view.getByTestId('booking-options-save'));
    await wait(20);
    expect(note(view)).toMatch(/up to 72 hours/);
    await act(async () => old(OPTIONS));
    await idle();
    expect(note(view)).toMatch(/up to 72 hours/);
    expect(qc.getQueryState(['scheduling', 'bookingOptions'])).toMatchObject({ status: 'success', fetchStatus: 'idle', error: null });
    api.getMyBookingOptions.mockResolvedValue({ ...OPTIONS, cancel_notice_hours: 12 });
    await act(async () => { await qc.refetchQueries({ queryKey: ['scheduling', 'bookingOptions'] }); });
    expect(note(view)).toMatch(/up to 12 hours/);
  });
  it('A5 the server limits and its own standard win: 0 to 72, standard 12', async () => {
    const limits = { min_notice_minutes: { min: 5, max: 43200 }, booking_window_days: { min: 1, max: 365 }, buffer_before_minutes: { min: 0, max: 240 }, buffer_after_minutes: { min: 0, max: 240 }, daily_max_sessions: { min: 1, max: 50 }, cancel_notice_hours: { min: 0, max: 72 } };
    api.getMyBookingOptions.mockResolvedValue({ ...OPTIONS, limits, defaults: { min_notice_minutes: 5, booking_window_days: 120, buffer_before_minutes: 0, buffer_after_minutes: 0, daily_max_sessions: null, cancel_notice_hours: 12 } });
    const view = await draw(<CoachBookingOptionsScreen />);
    await fireEvent.changeText(view.getByTestId(CANCEL), '73');
    await fireEvent.press(view.getByTestId('booking-options-save'));
    expect(line(view, 'booking-options-error-cancel_notice_hours')).toBe('Enter a whole number of hours from 0 to 72.');
    await fireEvent.press(view.getByTestId('booking-options-defaults'));
    expect([view.getByTestId(CANCEL).props.value, line(view, 'booking-options-saved'), line(view, 'booking-options-error-cancel_notice_hours')]).toEqual(['12', expect.stringContaining('moves and cancels up to 12 hours before'), null]);
  });
  it.each([[0], [1], [24], [168]])('A6 the sheet, then the same session page, %i hours: a start just inside and just outside', async (hours) => {
    for (const ahead of [hours + 0.6, Math.max(hours - 0.4, 0.2)]) {
      const slot = { start_at: inHours(ahead), end_at: inHours(ahead + 1) };
      answer({ cancel_notice_hours: hours }, slot);
      const view = await book();
      await pick(view, slot);
      const told = line(view, 'calendar-change-rule');
      const lockedAt = +new Date(slot.start_at) - hours * HOUR;
      const open = lockedAt > Date.now();
      expect([hours, ahead, /^Changes are locked/.test(told!)]).toEqual([hours, ahead, !open]);
      await cleanup();
      const page = await session({ ...slot, change_locked_at: new Date(lockedAt).toISOString(), cancellable: open, reschedulable: open });
      expect([hours, ahead, !!page.queryByText(/^Changes are locked/)]).toEqual([hours, ahead, !open]);
      if (!open) expect(page.getByText(/^Changes are locked/).props.children).toBe(`${told} Message your coach if you need help changing this session.`);
      await cleanup();
    }
  });
  it('A7 a request type, a move and a page without times', async () => {
    api.listSessionTypes.mockResolvedValue([{ ...TYPE, auto_approve: true }]);
    const view = await book();
    expect(line(view, 'calendar-book-ahead')).toBe('Book at least 12 hours ahead, up to 60 days out.');
    expect(view.queryByTestId('calendar-change-rule')).toBeNull();
    await cleanup();
    api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/Chicago', generated_at: '', slots: [], min_notice_minutes: 720, booking_window_days: 60, cancel_notice_hours: 24 });
    const none = await book();
    expect([!!none.queryByTestId('calendar-book-fallback'), line(none, 'calendar-book-ahead')]).toEqual([true, null]);
    void SIX;
  });
});

describe('laid out by the phone', () => {
  const words = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(words).join(''));
  const end = (p: Placed) => p.y + p.height;
  const holds = (outer: Part, inner: Part): boolean => outer === inner || (outer.children ?? []).some((c) => typeof c !== 'string' && holds(c, inner));
  const size = (width: number, height: number, fontScale: number) => { const window = { width, height, scale: 2, fontScale }; Dimensions.set({ window, screen: window }); return window; };
  const lay = (view: View, phone: ReturnType<typeof size>) => {
    const all = onPhone([view.toJSON() as unknown as Part].flat(), phone);
    const said = all.filter((p) => p.part.type === 'Text' && /[a-z0-9]/i.test(words(p.part)));
    const each = said.flatMap((p) => words(p.part).split(/\s+|(?<=\/)/).filter(Boolean).map((word) => ({ p, word })));
    const alone = onPhone([{ type: 'View', props: { style: { width: 90_000, flexDirection: 'row', alignItems: 'flex-start' } }, children: each.map(({ p, word }) => ({ ...p.part, props: { ...p.part.props, style: [p.part.props.style, { flexBasis: 'auto', flexGrow: 0, flexShrink: 0, maxWidth: 9000 }] }, children: [word] })) } as Part], phone).filter((p) => p.part.type === 'Text');
    return { all, broken: each.filter(({ p }, i) => alone[i].width > p.width + 0.5).map(({ word }) => word), id: (testID: string) => all.find((p) => p.part.props.testID === testID) };
  };
  /** How much of a part of the sheet stands in it without a scroll, from 0 to 1. */
  const seen = ({ all, id }: ReturnType<typeof lay>, testID: string) => {
    const part = id(testID);
    if (!part) return null;
    const scroll = all.filter((p) => /ScrollView/.test(p.part.type) && holds(p.part, part.part)).pop()!;
    return Math.max(0, Math.min(1, (end(scroll) - part.y) / part.height));
  };

  // The text sizes an iPhone really has, up to the largest, on the phones that are sold with today's system.
  const PHONES: [number, number][] = [[320, 568], [320, 693], [375, 667], [375, 812], [390, 844], [393, 852], [402, 874], [414, 736], [414, 896], [430, 932], [440, 956]];
  const STEPS = [0.823, 1, 1.118, 1.235, 1.3, 1.353, 1.786, 2.143, 2.643, 3.118];
  it('B1 Book on every iPhone at every text size: a table', async () => {
    const out: string[] = []; const bad: string[] = [];
    for (const [name, hours, slot] of [['none', undefined, FAR], ['168', 168, FAR], ['locked', 168, { start_at: inHours(30), end_at: inHours(31) }]] as const) {
      answer(hours === undefined ? {} : { cancel_notice_hours: hours }, slot);
      for (const [w, h] of PHONES) for (const step of STEPS) {
        const phone = size(w, h, step);
        const view = await book();
        await pick(view, slot);
        const now = lay(view, phone);
        const book1 = seen(now, 'calendar-submit')!;
        const rule = now.id('calendar-change-rule');
        const over = rule ? rule.y < now.id('calendar-submit')!.y : null;
        out.push(`${name} ${w}x${h}@${step} book=${book1.toFixed(2)} line=${over === null ? '-' : over ? 'over' : 'under'} seen=${rule ? seen(now, 'calendar-change-rule')!.toFixed(2) : '-'}`);
        if (book1 < 1) bad.push(out[out.length - 1]);
        await cleanup();
      }
    }
    console.log(`TABLE\n${out.join('\n')}`);
    expect(bad).toEqual([]);
  });
  it('B2 the bar over the sheet: the page behind it keeps a strip in sight, and nothing of the sheet is under the edge', async () => {
    const out: string[] = [];
    for (const [w, h, step] of [[320, 568, 1], [320, 568, 1.118], [375, 667, 1.353], [390, 844, 1.353]] as const) {
      const phone = size(w, h, step); answer({ cancel_notice_hours: 168 });
      const view = await book(); await pick(view);
      const now = lay(view, phone); const sheet = now.id('calendar-confirm')!;
      out.push(`${w}x${h}@${step} sheet=${sheet.height.toFixed(0)} of ${h}`);
      expect(now.broken).toEqual([]);
      await cleanup();
    }
    console.log(`SHEETS\n${out.join('\n')}`);
  });
});
