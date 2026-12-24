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


describe('ATTACK sheet', () => {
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

  // iPhone text steps: 1.118 1.235 1.353 (largest without the accessibility sizes), 1.786 2.143 2.643 3.571
  const PHONES: [number, number, number[]][] = [
    [320, 568, [1, 1.118, 1.235, 1.353, 1.786, 3.571]], [320, 693, [1.118, 1.353, 1.786]], [375, 667, [1.118, 1.235, 1.353, 1.786, 2.143]], [375, 812, [1.353, 1.786]],
    [390, 844, [1.353, 1.786]], [393, 852, [1.353, 1.786]], [402, 874, [1.353, 1.786]], [414, 736, [1.353, 1.786]], [414, 896, [1.353, 1.786]], [430, 932, [1.353, 1.786, 2.143]], [440, 956, [1.786, 2.143]],
  ];
  const cases = PHONES.flatMap(([w, h, s]) => s.flatMap((scale) => (['book', 'move'] as const).map((way) => [w, h, scale, way] as const)));
  it.each(cases)('%i x %i text %d %s', async (width, height, scale, way) => {
    const phone = size(width, height, scale);
    const params = way === 'move' ? { rescheduleSessionId: 's' } : {};
    const one = async (hours: number | undefined, fail: object) => {
      answer(hours === undefined ? {} : { cancel_notice_hours: hours });
      api.getSession.mockResolvedValue({ id: 's', coach_id: 'coach-1', session_type_id: 'st-1', status: 'scheduled', start_at: inHours(90), end_at: inHours(91) });
      api.requestSession.mockRejectedValue(fail); api.rescheduleSession.mockRejectedValue(fail);
      const view = await book(params);
      await pick(view);
      const before = lay(view, phone);
      await fireEvent.press(view.getByTestId('calendar-submit'));
      await waitFor(() => expect(view.getByTestId('calendar-book-error')).toBeTruthy());
      await idle();
      const after = lay(view, phone);
      const out = { before: seen(before, 'calendar-submit'), line: seen(before, 'calendar-change-rule'), over: !!before.id('calendar-change-rule') && before.id('calendar-change-rule')!.y < before.id('calendar-submit')!.y,
        after: ['calendar-submit', 'calendar-book-error', 'calendar-verify-booking'].map((id) => { const s = seen(after, id); return s === null ? null : Math.round(s * 100) / 100; }), broken: before.broken.join() };
      await cleanup();
      return out;
    };
    const timeout = { code: 'ECONNABORTED', message: 'timeout' };
    const refused = { response: { status: 403, data: { code: 'COACH_NOT_BOOKABLE' } } };
    const rows = [];
    for (const fail of [timeout, refused]) rows.push([await one(undefined, fail), await one(168, fail)]);
    console.log('SHEET', width, height, scale, way, 'before', rows[0][1].before, 'line', rows[0][1].line, 'over', rows[0][1].over, '| timeout plain', JSON.stringify(rows[0][0].after), 'ruled', JSON.stringify(rows[0][1].after), '| refused plain', JSON.stringify(rows[1][0].after), 'ruled', JSON.stringify(rows[1][1].after), 'broken', rows[0][1].broken || '-');
    expect(rows[0][1].before).toBe(rows[0][0].before);
    for (const [plain, ruled] of rows) expect(ruled.after).toEqual(plain.after);
    if (scale <= 1.353) expect(rows[0][1].before).toBe(1);
  });
});

describe('ATTACK pairs', () => {
  it.each([[20159, 14, 167], [1439, 2, 25], [1441, 2, 24], [60, 1, 2], [10080, 30, 168], [5, 365, 12], [59, 7, 0]])('%i %i %i', async (min_notice_minutes, booking_window_days, cancel_notice_hours) => {
    answer({ min_notice_minutes, booking_window_days, cancel_notice_hours });
    const told = note(await draw(<CoachHoursScreen />));
    await cleanup();
    const client = await book();
    const ahead = line(client, 'calendar-book-ahead');
    await pick(client);
    console.log('PAIR', told);
    expect(told).toBe(`\u201C${ahead} ${line(client, 'calendar-change-rule')}\u201D`);
  });
  it('the row under the client\u2019s hands: no line without times, both lines on the welcome road', async () => {
    api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'America/Chicago', generated_at: '', slots: [], min_notice_minutes: 5, booking_window_days: 60, cancel_notice_hours: 24 });
    const none = await book();
    expect([line(none, 'calendar-book-ahead'), !!none.getByTestId('calendar-book-fallback')]).toEqual([null, true]);
  });
  it('an error, then another try: where the line stands while it is sent', async () => {
    answer({ cancel_notice_hours: 24 });
    const refused = { response: { status: 403, data: { code: 'COACH_NOT_BOOKABLE' } } };
    api.requestSession.mockRejectedValueOnce(refused);
    const view = await book();
    await pick(view);
    const order = () => { const ids: string[] = []; const walk = (n: any) => { if (!n || typeof n === 'string') return; if (n.props?.testID) ids.push(n.props.testID); (n.children ?? []).forEach(walk); }; [view.toJSON() as any].flat().forEach(walk); return ids.filter((id) => ['calendar-submit', 'calendar-change-rule', 'calendar-book-error'].includes(id)); };
    const first = order();
    await fireEvent.press(view.getByTestId('calendar-submit')); await idle();
    const second = order();
    api.requestSession.mockImplementation(() => new Promise(() => undefined));
    await act(async () => { fireEvent.press(view.getByTestId('calendar-submit')); await new Promise((d) => setTimeout(d, 5)); });
    console.log('ORDER', JSON.stringify([first, second, order()]));
  });
});

describe('ATTACK the sixth rule', () => {
  const save = async (view: View) => { await fireEvent.press(view.getByTestId('booking-options-save')); await idle(); };
  it.each([[' 12 ', 12], ['007', 7], ['-1', null], ['1e2', null], ['12h', null], ['\u0661\u0662', null], ['24.0', null], ['167', 167]])('typed %j', async (typed, sent) => {
    api.updateMyBookingOptions.mockImplementation(async (input) => ({ ...OPTIONS, ...input }));
    const view = await draw(<CoachBookingOptionsScreen />);
    await fireEvent.changeText(view.getByTestId(CANCEL), typed as string);
    await save(view);
    expect(api.updateMyBookingOptions.mock.calls[0]?.[0].cancel_notice_hours ?? null).toBe(sent);
    expect(line(view, 'booking-options-error-cancel_notice_hours')).toBe(sent === null ? 'Enter a whole number of hours from 0 to 168.' : null);
  });
  it('the server\u2019s own words of a refusal, as an array too; its own limits; way in at a rule that this server has not', async () => {
    const message = 'Notice to move or cancel (hours) must be a whole number from 0 to 168.';
    for (const said of [message, [message]]) {
      api.updateMyBookingOptions.mockRejectedValue({ response: { status: 400, data: { code: 'INVALID_BOOKING_OPTIONS', message: said } } });
      const view = await draw(<CoachBookingOptionsScreen />);
      await save(view);
      expect(line(view, 'booking-options-error-cancel_notice_hours')).toBe(message);
      await cleanup();
    }
    const L = { min: 0, max: 72 };
    api.getMyBookingOptions.mockResolvedValue({ ...OPTIONS, limits: { min_notice_minutes: { min: 5, max: 43200 }, booking_window_days: { min: 1, max: 365 }, buffer_before_minutes: { min: 0, max: 240 }, buffer_after_minutes: { min: 0, max: 240 }, daily_max_sessions: { min: 1, max: 50 }, cancel_notice_hours: L } });
    const limited = await draw(<CoachBookingOptionsScreen />);
    await fireEvent.changeText(limited.getByTestId(CANCEL), '73');
    await save(limited);
    expect(line(limited, 'booking-options-error-cancel_notice_hours')).toBe('Enter a whole number of hours from 0 to 72.');
    await cleanup();
    answer({});
    const old = await draw(<CoachBookingOptionsScreen route={{ params: { rule: 'cancel_notice_hours' } }} />);
    await fireEvent(old.getByTestId('coach-booking-options'), 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 700 } } });
    await fireEvent(old.getByTestId('coach-booking-options'), 'contentSizeChange', 390, 1600);
    expect(old.queryByTestId(CANCEL)).toBeNull();
  });
  it('two saves whose answers cross: what the row says at the end (server holds the second)', async () => {
    const { useUpdateBookingOptions } = jest.requireActual('../hooks/useCalendar');
    let one: { mutate: (i: object) => void } | null = null; let two: typeof one = null;
    const Saves = () => { one = useUpdateBookingOptions(); two = useUpdateBookingOptions(); return null; };
    const view = await draw(<><CoachHoursScreen /><Saves /></>);
    let first: (v: object) => void = () => undefined; let second: typeof first = () => undefined; let get: typeof first = () => undefined;
    api.updateMyBookingOptions.mockImplementationOnce(() => new Promise((d) => { first = d; })).mockImplementationOnce(() => new Promise((d) => { second = d; }));
    const tick = () => act(async () => { for (let i = 0; i < 10; i += 1) await new Promise((d) => setTimeout(d, 0)); });
    await act(async () => { one!.mutate({ cancel_notice_hours: 12 }); two!.mutate({ cancel_notice_hours: 48 }); });
    await act(async () => second({ ...OPTIONS, cancel_notice_hours: 48 })); await tick();
    api.getMyBookingOptions.mockImplementation(() => new Promise((d) => { get = d; }));
    void clients[clients.length - 1].refetchQueries({ queryKey: ['scheduling', 'bookingOptions'] }, { cancelRefetch: false }); await tick();
    await act(async () => first({ ...OPTIONS, cancel_notice_hours: 12 })); await tick();
    await act(async () => get({ ...OPTIONS, cancel_notice_hours: 48 })); await tick();
    console.log('CROSS', view.getByLabelText(/^Clients can move or cancel/).props.accessibilityLabel);
  });
});
