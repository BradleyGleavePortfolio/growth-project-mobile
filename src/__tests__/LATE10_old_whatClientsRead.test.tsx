import { notifyManager as lateBy } from '@tanstack/react-query';
const lateClock = setTimeout;
lateBy.setScheduler((told) => { lateClock(told, 10); });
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

describe('the note of Your hours and the pages of a client say the same', () => {
  it.each([
    [{ min_notice_minutes: 720, booking_window_days: 60, cancel_notice_hours: 24 }, '24 hours before'], [{ min_notice_minutes: 5, booking_window_days: 1, cancel_notice_hours: 0 }, 'Until the start'],
    [{ min_notice_minutes: 2880, booking_window_days: 365, cancel_notice_hours: 1 }, '1 hour before'], [{ min_notice_minutes: 90, booking_window_days: 120 }, null],
  ])('%j', async (numbers, value) => {
    answer(numbers);
    const coach = await draw(<CoachHoursScreen />);
    const [told, row] = [note(coach), coach.queryByLabelText(/^Clients can move or cancel/)?.props.accessibilityLabel ?? null];
    expect(coach.getByText('What your clients read when they book')).toBeTruthy();
    expect(row).toBe(value && `Clients can move or cancel: ${value}. Edit`);
    await cleanup();
    const client = await book();
    const ahead = line(client, 'calendar-book-ahead');
    await pick(client);
    const change = line(client, 'calendar-change-rule');
    expect([!!ahead, !!change]).toEqual([true, value !== null]);
    expect(told).toBe(`\u201C${[ahead, change].filter(Boolean).join(' ')}\u201D`);
  });

  it('only while clients can book: not without hours, without an active type, without options, nor before the types are read; still there when that read fails', async () => {
    const seen = async () => { const view = await draw(<CoachHoursScreen />); const there = note(view) !== null; await cleanup(); return there; };
    expect(await seen()).toBe(true);
    api.listSessionTypes.mockRejectedValue({ response: { status: 500, data: {} } });
    expect(await seen()).toBe(true);
    let answered: (types: object[]) => void = () => undefined;
    api.listSessionTypes.mockReturnValueOnce(new Promise((done) => { answered = done; }));
    const waits = await draw(<CoachHoursScreen />, async () => { await act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((done) => setTimeout(done, 0)); }); });
    expect([!!waits.queryByLabelText('Clients can move or cancel: 24 hours before. Edit'), note(waits)]).toEqual([true, null]);
    await act(async () => answered([TYPE]));
    await idle();
    expect(note(waits)).not.toBeNull();
    await cleanup();
    api.listSessionTypes.mockResolvedValue([{ ...TYPE, archived_at: '2026-01-01' }]);
    expect(await seen()).toBe(false);
    api.listSessionTypes.mockResolvedValue([TYPE]);
    api.getAvailability.mockResolvedValueOnce([]);
    expect(await seen()).toBe(false);
    for (const status of [404, 500]) {
      api.getMyBookingOptions.mockRejectedValue({ response: { status, data: {} } });
      expect(await seen()).toBe(false);
    }
  });

  it('an account that no longer has booking options, after an answer was read: the note goes with the rules', async () => {
    const coach = await draw(<CoachHoursScreen />);
    expect([!!coach.queryByTestId('coach-hours-rules'), note(coach) !== null]).toEqual([true, true]);
    api.getMyBookingOptions.mockRejectedValue({ response: { status: 404, data: {} } });
    await act(async () => { await clients[0].refetchQueries({ queryKey: ['scheduling', 'bookingOptions'] }); });
    await idle();
    expect([!!coach.queryByTestId('coach-hours-rules'), note(coach) !== null]).toEqual([false, false]);
  });

  it('the row opens Booking options at the sixth rule', async () => {
    const coach = await draw(<CoachHoursScreen />);
    await fireEvent.press(coach.getByLabelText('Clients can move or cancel: 24 hours before. Edit'));
    expect(mockNavigate).toHaveBeenCalledWith('CoachBookingOptions', { rule: 'cancel_notice_hours' });
  });
});

describe('the sixth rule in Booking options', () => {
  const save = async (view: View) => { await fireEvent.press(view.getByTestId('booking-options-save')); await idle(); };
  it.each([['0', 0], ['168', 168]])('%s hours is saved, and no other rule goes with it', async (typed, sent) => {
    api.updateMyBookingOptions.mockImplementation(async (input) => ({ ...OPTIONS, ...input }));
    const view = await draw(<CoachBookingOptionsScreen />);
    expect([view.getByTestId(CANCEL).props.value, view.getByTestId(CANCEL).props.accessibilityLabel]).toEqual(['24', 'Clients can move or cancel, in hours before']);
    await fireEvent.changeText(view.getByTestId(CANCEL), typed);
    await save(view);
    expect(api.updateMyBookingOptions.mock.calls).toEqual([[{ cancel_notice_hours: sent }]]);
    expect(line(view, 'booking-options-saved')).toMatch(/^Booking options saved\./);
  });

  it('a number saved there stands in the row and in the note, both pages of one app', async () => {
    api.updateMyBookingOptions.mockImplementation(async (input) => { answer(input); return { ...OPTIONS, ...input }; });
    const view = await draw(<><CoachBookingOptionsScreen /><CoachHoursScreen /></>);
    await fireEvent.changeText(view.getByTestId(CANCEL), '0');
    expect(note(view)).toMatch(/up to 24 hours before it starts/); // nothing of what is only typed
    await save(view);
    expect(view.getByLabelText('Clients can move or cancel: Until the start. Edit')).toBeTruthy();
    expect(note(view)).toMatch(/You can move or cancel until it starts\./);
  });

  it.each(['169', '', '1.5'])('"%s" is not sent, and the rule says why', async (typed) => {
    const view = await draw(<CoachBookingOptionsScreen />);
    await fireEvent.changeText(view.getByTestId(CANCEL), typed);
    await save(view);
    expect([line(view, 'booking-options-error-cancel_notice_hours'), api.updateMyBookingOptions.mock.calls.length]).toEqual(['Enter a whole number of hours from 0 to 168.', 0]);
  });

  it('a server that allows 72 hours at most: 73 is not sent, and the rule names 72', async () => {
    const limits = { min_notice_minutes: { min: 5, max: 43_200 }, booking_window_days: { min: 1, max: 365 }, buffer_before_minutes: { min: 0, max: 240 }, buffer_after_minutes: { min: 0, max: 240 }, daily_max_sessions: { min: 1, max: 50 }, cancel_notice_hours: { min: 0, max: 72 } };
    answer({ ...OPTIONS, limits });
    const view = await draw(<CoachBookingOptionsScreen />);
    await fireEvent.changeText(view.getByTestId(CANCEL), '73');
    await save(view);
    expect([line(view, 'booking-options-error-cancel_notice_hours'), api.updateMyBookingOptions.mock.calls.length]).toEqual(['Enter a whole number of hours from 0 to 72.', 0]);
  });

  it('a server whose standard is 12 hours: the standard options fill in 12 and say so', async () => {
    answer({ ...OPTIONS, defaults: { min_notice_minutes: 5, booking_window_days: 120, buffer_before_minutes: 0, buffer_after_minutes: 0, daily_max_sessions: null, cancel_notice_hours: 12 } });
    const view = await draw(<CoachBookingOptionsScreen />);
    await fireEvent.press(view.getByTestId('booking-options-defaults'));
    expect([view.getByTestId(CANCEL).props.value, line(view, 'booking-options-saved')]).toEqual(['12', expect.stringContaining('moves and cancels up to 12 hours before.')]);
  });

  it('a refusal of the server stands under it', async () => {
    const message = 'Notice to move or cancel must be a whole number of hours.';
    api.updateMyBookingOptions.mockRejectedValue({ response: { status: 400, data: { code: 'INVALID_BOOKING_OPTIONS', message } } });
    const view = await draw(<CoachBookingOptionsScreen />);
    await save(view);
    expect(line(view, 'booking-options-error-cancel_notice_hours')).toBe(message);
  });

  it('a server without the number: no rule, nothing sent of it, also after the standard options; with it they name the 24 hours', async () => {
    const filled = async () => { const view = await draw(<CoachBookingOptionsScreen />); await fireEvent.press(view.getByTestId('booking-options-defaults')); return view; };
    expect(line(await filled(), 'booking-options-saved')).toBe('Standard options filled in: 5 minutes notice, 120 days ahead, no breaks, no limit on sessions in a day, moves and cancels up to 24 hours before. Save to apply them.');
    await cleanup();
    answer({});
    api.updateMyBookingOptions.mockImplementation(async (input) => ({ ...without(OPTIONS), ...input }));
    const view = await filled();
    expect([!!view.queryByTestId(CANCEL), line(view, 'booking-options-saved')]).toEqual([false, 'Standard options filled in: 5 minutes notice, 120 days ahead, no breaks, no limit on sessions in a day. Save to apply them.']);
    await save(view);
    expect(api.updateMyBookingOptions.mock.calls[0][0]).toEqual({ min_notice_minutes: 5, booking_window_days: 120, buffer_before_minutes: 0, buffer_after_minutes: 0, daily_max_sessions: null });
    expect('cancel_notice_hours' in api.updateMyBookingOptions.mock.calls[0][0]).toBe(false);
  });
});

describe('the pages of a client', () => {
  it('a move says nothing of how early to book; a start inside the time says that changes are locked, before Book', async () => {
    const near = { start_at: inHours(30), end_at: inHours(31) };
    answer({ cancel_notice_hours: 48 }, near);
    api.getSession.mockResolvedValue({ id: 's', coach_id: 'coach-1', session_type_id: 'st-1', status: 'scheduled', start_at: inHours(90), end_at: inHours(91) });
    const view = await book({ rescheduleSessionId: 's' });
    expect(line(view, 'calendar-book-ahead')).toBeNull();
    await pick(view, near);
    expect(line(view, 'calendar-change-rule')).toBe('Changes are locked within 48 hours of the start.');
  });

  const HELP = ' Message your coach if you need help changing this session.';
  const OVER = 'This session has started, so it can no longer be changed here. Message your coach if you need help.';
  it.each([[48, `Changes are locked within 48 hours of the start.${HELP}`], [21, `Changes are locked within 21 hours of the start.${HELP}`], [0, OVER], [undefined, `Changes are locked within 24 hours of the start.${HELP}`]])(
    'a locked session, %s hours before its start', async (hours, sentence) => {
      const start = inHours(20);
      const view = await session({ start_at: start, ...(hours === undefined ? {} : { change_locked_at: new Date(+new Date(start) - hours * HOUR).toISOString() }) });
      expect(view.getByText(sentence)).toBeTruthy();
      expect(view.queryByTestId('calendar-cancel')).toBeNull(); // whether it is locked stays the server's word
    });
  it('one hour, and a session the server leaves open says nothing of a lock', async () => {
    const start = inHours(0.5);
    const locked = await session({ start_at: start, change_locked_at: new Date(+new Date(start) - HOUR).toISOString() });
    expect(locked.getByText(`Changes are locked within 1 hour of the start.${HELP}`)).toBeTruthy();
    await cleanup();
    const free = await session({ cancellable: true, reschedulable: true, change_locked_at: inHours(19) });
    expect([!!free.queryByText(/locked/), !!free.queryByTestId('calendar-cancel')]).toEqual([false, true]);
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
  const SIZES = [[320, 568], [320, 693], [375, 667], [390, 844]].flatMap(([w, h]) => [1, 1.3, 2].map((scale) => [w, h, scale] as const));

  it.each(SIZES)('the confirm sheet, %i by %i, text at %d: Book is whole in sight, and its answer no less than without the line', async (width, height, scale) => {
    const phone = size(width, height, scale);
    const sheet = async (hours?: number) => {
      answer(hours === undefined ? {} : { cancel_notice_hours: hours });
      api.requestSession.mockRejectedValue({ code: 'ECONNABORTED', message: 'timeout' });
      const view = await book();
      await pick(view);
      const before = lay(view, phone);
      await fireEvent.press(view.getByTestId('calendar-submit'));
      await waitFor(() => expect(view.getByTestId('calendar-verify-booking')).toBeTruthy());
      const after = lay(view, phone);
      await cleanup();
      return { before, answers: ['calendar-submit', 'calendar-book-error', 'calendar-verify-booking'].map((id) => seen(after, id)) };
    };
    const [plain, ruled] = [await sheet(), await sheet(168)];
    expect([seen(ruled.before, 'calendar-submit'), !!plain.before.id('calendar-change-rule')]).toEqual([1, false]);
    expect(ruled.answers).toEqual(plain.answers);
    expect(ruled.before.broken).toEqual(plain.before.broken);
    // As drawn, over the button, up to 130 percent on every phone of today.
    if (scale === 1 || (scale === 1.3 && height > 600)) expect(ruled.before.id('calendar-change-rule')!.y).toBeLessThan(ruled.before.id('calendar-submit')!.y);
  });

  it.each(SIZES)('the note, the sixth row and the sixth rule, %i by %i, text at %d: every word is whole', async (width, height, scale) => {
    const phone = size(width, height, scale);
    answer({ min_notice_minutes: 20159, booking_window_days: 365, cancel_notice_hours: 168 });
    const hours = lay(await draw(<CoachHoursScreen />), phone);
    expect(hours.broken).toEqual([]);
    const row = hours.all.find((p) => p.part.props.accessibilityLabel === 'Clients can move or cancel: 168 hours before. Edit')!;
    expect([row.height >= 52, row.x >= 24, row.x + row.width <= width - 24]).toEqual([true, true, true]);
    await cleanup();
    const view = await draw(<CoachBookingOptionsScreen />);
    await fireEvent.changeText(view.getByTestId(CANCEL), '169');
    await fireEvent.press(view.getByTestId('booking-options-save'));
    const rule = lay(view, phone);
    expect(rule.broken).toEqual([]);
    // The room between the stack's bar and the keyboard holds the field and Save together, so an iPhone brings both up.
    const [field, save] = [rule.id(CANCEL)!, rule.id('booking-options-save')!];
    const room = { 667: 667 - 64 - 260, 844: 844 - 91 - 336 }[height];
    if (room && scale === 1) expect(end(save) - field.y).toBeLessThanOrEqual(room);
  });
});
