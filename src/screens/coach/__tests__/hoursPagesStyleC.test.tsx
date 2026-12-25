/**
 * COACH-HOURS-C-M (owner #DYN-E31 "no more cream screens at all"; K5 Style C, C_availability): the four pages behind
 * Hours and rules, and the sheet for one appointment type. In every state the forest top is the first thing in the
 * scroll, one green with the phone's own bar over it (navigation/forestBar.tsx, coachForestBars.test.tsx), and what
 * stands under it is in white cards. The words, the testIDs and what a button waits for are the ones of before.
 *
 * The real pages with their reads and saves in hand, on a phone with a 47 pt clock inset.
 */
import React from 'react';
import { DeviceEventEmitter, Platform, StyleSheet, View } from 'react-native';
import { act, fireEvent, render, within } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { lightTokens } from '../../../theme/tokens';

jest.mock('../../../api/schedulingApi', () => ({ ...jest.requireActual('../../../api/schedulingApi'), resolveClientTimezone: () => 'America/New_York' }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));
const mockStatusBars: string[] = [];
jest.mock('expo-status-bar', () => ({ StatusBar: ({ style }: { style: string }) => { mockStatusBars.push(style); return null; } }));

type Read = { data?: unknown; isLoading?: boolean; isError?: boolean; error?: unknown; refetch?: jest.Mock };
type Save = { mutate: jest.Mock; isPending?: boolean; isError?: boolean; isSuccess?: boolean; error?: unknown };
const mockReads: Record<string, Read> = {};
const mockSaves: Record<string, Save> = {};
// Functions, since the mocks below run before any const here has its value.
function mockRead(name: string) { return () => ({ isLoading: false, isError: false, error: null, ...mockReads[name] }); }
function mockSave(name: string) { return () => ({ isPending: false, isError: false, isSuccess: false, error: null, ...mockSaves[name] }); }
jest.mock('../../../hooks/useScheduling', () => ({
  useCoachAvailability: mockRead('windows'), useSetAvailability: mockSave('windows'),
  useCreateSessionType: mockSave('newType'), useUpdateSessionType: mockSave('type'),
}));
jest.mock('../../../hooks/useCalendar', () => ({
  ...jest.requireActual('../../../hooks/useCalendar'),
  useSchedulingTimezone: mockRead('zone'), useBookingOptions: mockRead('options'), useCoachAppointmentTypes: mockRead('types'), useMyAvailabilityOverrides: mockRead('off'),
  useUpdateBookingOptions: mockSave('options'), useCreateAvailabilityOverride: mockSave('off'), useDeleteAvailabilityOverride: mockSave('removeOff'),
}));

import CoachAvailabilityEditorScreen from '../CoachAvailabilityEditorScreen';
import CoachAppointmentTypesScreen from '../CoachAppointmentTypesScreen';
import CoachBookingOptionsScreen from '../CoachBookingOptionsScreen';
import CoachTimeOffScreen from '../CoachTimeOffScreen';
import { calendarDateInZone } from '../../../calendar/calendarTime';
import { dayWord } from '../calendar/pickHours';

const GREEN = lightTokens.surface.masthead;
const CLOCK = 47;
const METRICS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: CLOCK, bottom: 34, left: 0, right: 0 } };
const OPTIONS = { min_notice_minutes: 720, booking_window_days: 30, buffer_before_minutes: 0, buffer_after_minutes: 10, daily_max_sessions: 6 };
const TYPE = { id: 'st-1', coach_id: 'coach-1', name: 'Weekly check-in', description: null, duration_minutes: 30, auto_approve: false, is_welcome: true, default_meeting_url: null, archived_at: null };
const FAR = '2099-12-24';
const OFF = 'Thu, Dec 24, 2099, off 1:00 PM to 3:00 PM';
const ZONE = 'In your time, Eastern (New York)'; // the phone's clock is the coach's here

type Node = { type: unknown; parent: Node | null; props: Record<string, unknown>; children: (Node | string)[] };
type Rendered = Awaited<ReturnType<typeof render>>;
const styleOf = (node: unknown) => (StyleSheet.flatten((node as Node).props.style as never) ?? {}) as Record<string, unknown>;
const parents = (node: unknown): Node[] => { const up = (node as Node).parent; return up ? [up, ...parents(up)] : []; };
const inside = (node: Node): Node[] => [node, ...node.children.flatMap((c) => (typeof c === 'string' ? [] : inside(c)))];
const words = (node: Node | string): string[] => (typeof node === 'string' ? [node] : node.type === 'Text' ? [node.children.flatMap(words).join('')] : node.children.flatMap(words));
/** Two nodes are compared with ===: a failing toBe would print the whole tree. */
const cardOf = (node: unknown) => parents(node).find((n) => styleOf(n).borderRadius === 16);

const beforeOS = Platform.OS;
const answerAs = (os: typeof Platform.OS) => Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
beforeEach(() => {
  mockStatusBars.length = 0;
  Object.assign(mockReads, {
    windows: { data: [{ id: 'w1', day_of_week: 1, start_minute: 540, end_minute: 1020, session_type_id: null }] }, zone: { data: 'America/New_York' },
    options: { data: { ...OPTIONS, coach_id: 'coach-1' } }, types: { data: [TYPE, { ...TYPE, id: 'st-2', name: 'Old call', is_welcome: false, archived_at: '2026-01-01' }] },
    off: { data: [{ id: 'o1', coach_id: 'coach-1', date: FAR, start_minute: 780, end_minute: 900, kind: 'block', note: 'Dentist' }] },
  });
  for (const name of ['windows', 'newType', 'type', 'options', 'off', 'removeOff']) mockSaves[name] = { mutate: jest.fn() };
});
afterEach(() => { answerAs(beforeOS); jest.restoreAllMocks(); });

const open = (page: React.ReactElement) => render(<SafeAreaProvider initialMetrics={METRICS}>{page}</SafeAreaProvider>);
const route = { key: 'a', name: 'CoachAvailabilityEditor' as const, params: { coachId: 'coach-1' } };
const PAGES = [
  { title: 'Weekly availability', read: 'windows', el: () => <CoachAvailabilityEditorScreen route={route} />, sub: ZONE,
    loading: 'Loading', failed: /load weekly availability/, again: 'Retry', filled: 'Monday' },
  { title: 'Booking options', read: 'options', el: () => <CoachBookingOptionsScreen />, sub: 'These rules apply to every appointment type, for new bookings and client moves. Sessions already booked keep their time.',
    loading: 'Loading booking options.', failed: /load booking options/, again: 'Refresh booking options', filled: 'Most sessions in a day' },
  { title: 'Appointment types', read: 'types', el: () => <CoachAppointmentTypesScreen />, sub: 'Clients book from these in their Calendar, inside your availability and time off.',
    loading: 'Loading.', failed: /load appointment types/, again: 'Refresh appointment types', filled: 'Weekly check-in' },
  { title: 'Time off', read: 'off', el: () => <CoachTimeOffScreen />, sub: ZONE,
    loading: 'Loading.', failed: /load time off/, again: 'Refresh time off', filled: OFF },
];
const page = (title: string) => PAGES.find((p) => p.title === title)!.el();

/** The forest top is the first thing drawn in the scroll, right under the bar (4 pt, no second clock inset). */
function expectTop(view: Rendered, title: string, sub?: string) {
  const head = view.getByRole('header', { name: title }) as unknown as Node;
  expect(styleOf(head)).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', fontSize: 40, color: lightTokens.textOnAccent });
  const top = head.parent!;
  expect(styleOf(top)).toMatchObject({ backgroundColor: GREEN, paddingTop: 4, marginHorizontal: -24, borderBottomLeftRadius: 24 });
  expect(words(top)).toEqual(sub ? [title, sub] : [title]);
  const scroll = parents(top).find((n) => /ScrollView$/.test(String(n.type)))!;
  expect(StyleSheet.flatten(scroll.props.contentContainerStyle as never)).toMatchObject({ paddingHorizontal: 24 });
  expect(words(scroll)[0]).toBe(title);
  // A pull down shows more green, never the page.
  expect(inside(scroll).map(styleOf)).toContainEqual(expect.objectContaining({ position: 'absolute', top: -1000, height: 1000, left: 0, right: 0, backgroundColor: GREEN }));
}

describe.each(PAGES)('$title', ({ title, read, el, sub, loading, failed, again, filled }) => {
  it('loading: the top, and three pale cards a screen reader hears once', async () => {
    mockReads[read] = { isLoading: true };
    const view = await open(el());
    expectTop(view, title, sub);
    expect((view.getByLabelText(loading) as unknown as Node).children.length).toBe(3);
  });

  it('failed: the top, and one white card with what failed and the button that reads again', async () => {
    const refetch = jest.fn();
    mockReads[read] = { isError: true, error: { response: { status: 500, data: {} } }, refetch };
    const view = await open(el());
    expectTop(view, title, sub);
    const card = cardOf(view.getByText(failed))!;
    expect(styleOf(card)).toMatchObject({ backgroundColor: lightTokens.bgSurface, borderRadius: 16, padding: 16 });
    const button = view.getByRole('button', { name: again });
    expect(cardOf(button) === card).toBe(true);
    await fireEvent.press(button);
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('filled: the top, and a white card', async () => {
    const view = await open(el());
    expectTop(view, title, sub);
    expect(styleOf(cardOf(view.getByText(filled)))).toMatchObject({ backgroundColor: lightTokens.bgSurface, padding: 16 });
  });

  it('no black, wine red or square button is left', async () => {
    const view = await open(el());
    if (title === 'Appointment types') await fireEvent.press(view.getByTestId('coach-types-add'));
    const drawn = view.getAllByRole('button').map((b) => [(b.props.accessibilityLabel as string | undefined) ?? words(b as unknown as Node).join(), styleOf(b)] as const);
    // Date, From and To have the look of the note's box: the page's own colour.
    const field = title === 'Time off' ? `|${lightTokens.bgPrimary}` : '';
    const boxes = drawn.filter(([, s]) => s.borderWidth || (s.backgroundColor && s.backgroundColor !== 'transparent'));
    expect(boxes.length).toBeGreaterThan(1);
    for (const [name, s] of boxes) {
      expect([name, s.backgroundColor ?? 'transparent']).toEqual([name, expect.stringMatching(new RegExp(`^(transparent|${lightTokens.accent}|${lightTokens.disabledBg}${field})$`))]);
      if (s.borderWidth) expect([name, s.borderColor]).toEqual([name, expect.stringMatching(new RegExp(`^(${lightTokens.border}|${lightTokens.accent})$`))]);
      expect([name, s.borderRadius]).toEqual([name, expect.any(Number)]);
    }
  });
});

const TODAY_WORD = dayWord(calendarDateInZone(new Date(), 'America/New_York'), calendarDateInZone(new Date(), 'America/New_York'));
/** Every word and testID of a page (with its sheet open) before COACH-HOURS-C-M, each once, sorted; the names of the rules are COACH-HOURS-CHART-M's. */
const TODAY: [title: string, words: string[], ids: string[]][] = [
  ['Weekly availability', [
      '5:00 PM', '9:00 AM', 'Add window', 'Friday', ZONE, 'Monday', 'No windows.', 'Remove', 'Saturday', 'Save availability', 'Sunday', 'Thursday',
      'Tuesday', 'Wednesday', 'Weekly availability', 'to',
    ], []],
  ['Booking options', [
      'A day stops taking bookings once it has this many sessions, requests included.', 'Book up to (days ahead)', 'Booking options',
      'Break after each session (minutes)', 'Break before (minutes)',
      'Clients cannot book a time sooner than this from now. Keep it under 14 days so clients can see open times.', 'Days',
      'Free time kept after a booked session before the next one can start.',
      'Free time kept before a booked session, so clients cannot book right up to it.', 'Hours',
      'Minimum notice', 'Minutes', 'Most sessions in a day', 'Open times are offered up to this many days from today.', 'Save booking options',
      'These rules apply to every appointment type, for new bookings and client moves. Sessions already booked keep their time.',
      'Use the standard options',
    ], [
      'booking-options-buffer-after', 'booking-options-buffer-before', 'booking-options-daily-max', 'booking-options-daily-max-on',
      'booking-options-defaults', 'booking-options-notice', 'booking-options-save', 'booking-options-unit-days', 'booking-options-unit-hours',
      'booking-options-unit-minutes', 'booking-options-window', 'coach-booking-options',
    ]],
  ['Appointment types', [
      '15', '20', '30', '30 minutes. You confirm each request.', '45', '60', 'Add appointment type', 'Appointment types', 'Archive',
      'Archived types stay here so you can restore them. Clients cannot book them.',
      'Clients book from these in their Calendar, inside your availability and time off.', 'Close', 'Confirm right away (no approval)',
      'Default call link (optional)', 'Description (optional)', 'Edit', 'Length in minutes', 'Name', 'New appointment type',
      'No default call link. You add a link to each session.', 'Old call (archived)', 'Restore', 'Save',
      'Used for sessions of this type that have no other call link. Clients see it only on confirmed sessions.', 'Weekly check-in',
      'Welcome call (new clients book this first)', 'Welcome call. New clients are asked to book this one first.',
    ], [
      'coach-type-archive-st-1', 'coach-type-archive-st-2', 'coach-type-auto', 'coach-type-duration', 'coach-type-edit-st-1', 'coach-type-edit-st-2',
      'coach-type-editor', 'coach-type-link', 'coach-type-name', 'coach-type-save', 'coach-type-st-1', 'coach-type-st-2', 'coach-type-welcome',
      'coach-type-welcome-st-1', 'coach-types', 'coach-types-add',
    ]],
  ['Time off', [
      'Add time off', 'Coming up', 'Date', 'Dentist', 'Full day', ZONE, 'Note for yourself (optional)', 'Remove', OFF, 'Time off',
      'Time off removes open times in Calendar. Existing bookings are not cancelled.', TODAY_WORD,
    ], [
      'coach-time-off', 'time-off-add', 'time-off-date', 'time-off-full-day', 'time-off-o1', 'time-off-remove-o1',
    ]],
];
it.each(TODAY)('%s: the words and the testIDs are the ones of before', async (title, before, ids) => {
  const view = await open(page(title));
  if (title === 'Appointment types') await fireEvent.press(view.getByTestId('coach-types-add'));
  const drawn = inside(view.root as unknown as Node);
  const once = (all: unknown[]) => [...new Set(all.filter(Boolean))].sort();
  expect(once(drawn.filter((n) => n.type === 'Text').flatMap(words))).toEqual(once(before));
  expect(once(drawn.map((n) => n.props.testID))).toEqual(ids);
});

/** On a phone a part goes to the next line only without flexShrink: Yoga counts the one part of a row that grows and shrinks as 0 wide. A browser wraps both. */
const wraps = (node: unknown) => expect([styleOf(node).flexGrow, styleOf(node).flexShrink ?? 0]).toEqual([1, 0]);

describe('what a coach could lose', () => {
  it('Weekly availability: the line of the zone is empty and keeps its height, and Save waits for the zone', async () => {
    mockReads.zone = { isLoading: true };
    const view = await open(page('Weekly availability'));
    expectTop(view, 'Weekly availability', ' ');
    const save = view.getByRole('button', { name: 'Save availability' });
    expect(save.props.accessibilityState).toMatchObject({ disabled: true });
    await fireEvent.press(save);
    expect(mockSaves.windows.mutate).not.toHaveBeenCalled();
  });

  it.each(['Weekly availability', 'Time off'])('%s: a zone that did not load can be asked for again, in a white card', async (title) => {
    const refetch = jest.fn();
    mockReads.zone = { isError: true, error: { response: { status: 500, data: {} } }, refetch };
    const view = await open(page(title));
    expect(!!cardOf(view.getByText(/load the calendar time zone/))).toBe(true);
    await fireEvent.press(view.getByRole('button', { name: 'Refresh calendar time zone' }));
    expect(refetch).toHaveBeenCalledTimes(1);
    expect(view.getByRole('button', { name: title === 'Time off' ? 'Add time off' : 'Save availability' }).props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('Weekly availability: when a window needs a second line, the end time goes there with Remove and neither stands alone', async () => {
    const view = await open(page('Weekly availability'));
    const label = (name: string) => view.getByLabelText(name) as unknown as Node;
    const [row, end] = [parents(label('Monday, start time')), parents(label('Monday, end time'))];
    const line = parents(label('Remove window'))[0];
    expect(end[0] === line).toBe(true); // the end time and Remove are one part of the wrapping row
    expect(line.parent === row[0]).toBe(true);
    expect(styleOf(row[0])).toMatchObject({ flexWrap: 'wrap' });
    wraps(line);
  });

  it('Time off: the form, from the date to Add, is one white card', async () => {
    const view = await open(page('Time off'));
    await fireEvent(view.getByTestId('time-off-full-day'), 'valueChange', false);
    const card = cardOf(view.getByTestId('time-off-date'));
    expect(styleOf(card)).toMatchObject({ backgroundColor: lightTokens.bgSurface });
    for (const id of ['time-off-full-day', 'time-off-start', 'time-off-end', 'time-off-add']) expect([id, cardOf(view.getByTestId(id)) === card]).toEqual([id, true]);
  });

  it('Booking options: each value stands in the row of its name, and what is wrong with it right under its own rule', async () => {
    const view = await open(page('Booking options'));
    const RULES = [
      ['Minimum notice', 'booking-options-notice', 'min_notice_minutes'], ['Book up to (days ahead)', 'booking-options-window', 'booking_window_days'],
      ['Break after each session (minutes)', 'booking-options-buffer-after', 'buffer_after_minutes'], ['Break before (minutes)', 'booking-options-buffer-before', 'buffer_before_minutes'],
      ['Most sessions in a day', 'booking-options-daily-max', 'daily_max_sessions'],
    ];
    for (const [, field] of RULES) await fireEvent.changeText(view.getByTestId(field), '999999');
    await fireEvent.changeText(view.getByTestId('booking-options-notice'), '0');
    await fireEvent.press(view.getByTestId('booking-options-save'));
    expect(mockSaves.options.mutate).not.toHaveBeenCalled();
    const card = cardOf(view.getByText('Minimum notice'))!;
    expect(card.children.length).toBe(5);
    RULES.forEach(([name, field, key], i) => {
      const rule = within(card.children[i] as never);
      if (i < 4) expect((rule.getByTestId(field) as unknown as Node).parent === (rule.getByText(name) as unknown as Node).parent).toBe(true);
      wraps(rule.getByText(name));
      expect(rule.getByTestId(field).props.value).toBeTruthy();
      expect(inside(card.children[i] as Node).filter((n) => n.props.testID).pop()?.props.testID).toBe(`booking-options-error-${key}`);
    });
    expect(view.getByText('Enter a whole number of sessions from 1 to 50, or turn off the limit.')).toBeTruthy();
    await fireEvent.press(view.getByTestId('booking-options-defaults'));
    expect(view.getByText('Standard options filled in: 5 minutes notice, 120 days ahead, no breaks, no limit on sessions in a day. Save to apply them.')).toBeTruthy();
  });
});

describe('the sheet for one appointment type', () => {
  const openSheet = async (press: string) => {
    const view = await open(page('Appointment types'));
    await fireEvent.press(view.getByTestId(press));
    return view;
  };
  const sheetOf = (view: Rendered) => parents(view.getByTestId('coach-type-editor')).find((n) => String(n.type) === 'Modal') as Node;

  it.each([['coach-types-add', 'New appointment type'], ['coach-type-edit-st-1', 'Edit appointment type']])('%s: the top, one white card of fields, then Save and Close', async (press, title) => {
    const view = await openSheet(press);
    expectTop(view, title);
    const card = cardOf(view.getByTestId('coach-type-name'))!;
    for (const id of ['coach-type-duration', 'coach-type-auto', 'coach-type-welcome', 'coach-type-link']) expect([id, cardOf(view.getByTestId(id)) === card]).toEqual([id, true]);
    expect([!!cardOf(view.getByTestId('coach-type-save')), !!cardOf(view.getByRole('button', { name: 'Close' }))]).toEqual([false, false]);
  });

  // FROM #1158: on Android the sheet is a whole window and takes the page's light clock. What stands behind it is green
  // now, over the scroll, so the clock stays readable; nothing asks for a dark one, which would vanish on the green.
  it('Android: the clock has the green behind it, fixed over the scroll; an iPhone has a page sheet and needs none', async () => {
    const strips = (view: Rendered) => inside(sheetOf(view)).filter((n) => styleOf(n).height === CLOCK);
    expect(strips(await openSheet('coach-types-add')).length).toBe(0);
    answerAs('android');
    const view = await openSheet('coach-types-add');
    const [strip] = strips(view);
    expect(strips(view).map((n) => styleOf(n).backgroundColor)).toEqual([GREEN]);
    const scroll = view.getByTestId('coach-type-editor') as unknown as Node;
    expect(strip.parent === parents(scroll)[0]).toBe(true);
    expect(strip.parent!.children.indexOf(strip)).toBeLessThan(strip.parent!.children.indexOf(scroll));
    expect(mockStatusBars).not.toContain('dark');
  });

  it('Android: over the keyboard the sheet ends above it and Save is in its scroll', async () => {
    answerAs('android');
    jest.spyOn(View.prototype, 'measure').mockImplementation((answer) => answer(0, 0, 360, 800, 0, 0));
    const view = await openSheet('coach-types-add');
    const scroll = view.getByTestId('coach-type-editor') as unknown as Node;
    await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', { endCoordinates: { screenX: 0, screenY: 504, width: 360, height: 296 } }); });
    expect(styleOf(parents(scroll)[0]).paddingBottom).toBe(296);
    expect(parents(view.getByTestId('coach-type-save')).includes(scroll)).toBe(true);
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', { endCoordinates: { screenX: 0, screenY: 800, width: 360, height: 0 } }); });
  });

  it('nothing closes it while it saves', async () => {
    const view = await openSheet('coach-types-add');
    mockSaves.newType.isPending = true;
    await fireEvent.changeText(view.getByTestId('coach-type-name'), 'Call'); // draws again
    await act(async () => { (sheetOf(view).props.onRequestClose as () => void)(); });
    await fireEvent.press(view.getByRole('button', { name: 'Close' }));
    expect(view.getByTestId('coach-type-save').props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    mockSaves.newType.isPending = false;
    await fireEvent.changeText(view.getByTestId('coach-type-name'), 'Call 2');
    await fireEvent.press(view.getByRole('button', { name: 'Close' }));
    expect(!!view.queryByTestId('coach-type-editor')).toBe(false);
  });
});
