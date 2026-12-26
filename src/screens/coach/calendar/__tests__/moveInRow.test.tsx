/**
 * @jest-environment ./src/__tests__/helpers/phoneZone.cjs
 * @jest-environment-options {"tz": "America/New_York"}
 *
 * COACH-SESSION-MOVE-M: a coach moves a session in its open row, on the real Calendar page. Only the server and the phone's own
 * picker are stand-ins. The number at the head of each case is the point of the order it holds; the last cases are laid out by the
 * phone's own engine (testSupport/phoneScreen.ts).
 */
import React from 'react';
import { AccessibilityInfo, Alert, Dimensions, ScrollView, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession, RescheduleSessionInput } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('@react-native-community/datetimepicker', () => ({ __esModule: true, default: (props: { display: string; style?: object }) =>
  require('react').createElement(require('react-native').View, { ...props, style: [props.style, { width: 310, height: props.display === 'inline' ? 380 : 216 }] }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), getOpenSlots: jest.fn(), getSession: jest.fn(), rescheduleSession: jest.fn(), cancelSession: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { calendarErrorMessage } from '../../../../calendar/schedulingErrors';
import { asks, jan, LINK, NOW, one } from '../../../../testSupport/coachDay';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';
import { cardStyles } from '../RequestCard';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const KIND = { id: 'kind-60', name: 'Strength session', duration_minutes: 60, auto_approve: true, is_welcome: false, archived: false };
const iso = (at: string) => jan(at).toISOString();
const session = (over: Partial<CoachingSession> = {}) => one('Jordan Fox', 'Strength session', '13 13:00', '13 14:00', { reschedulable: true, session_type: KIND, ...over });
const refused = (status: number, code?: string) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data: { code } } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
/** What the server holds. */
let held: CoachingSession[];
let open: string[];
const take = (id: string, input: Partial<RescheduleSessionInput>, by: 'coach' | 'client' = 'coach') => {
  held = held.map((s) => (s.id === id ? { ...s, ...input, moved_from_start_at: s.start_at, moved_by_role: by } : s));
  return held.find((s) => s.id === id)!;
};
let clients: QueryClient[] = [];
let said: jest.SpyInstance;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW }); // Wednesday, January 13, 9:41 AM
  held = [session(), one('Leo Park', 'Check-in call', '14 9:00', '14 9:30', { reschedulable: true })];
  open = [...[13, 14, 15, 16].map((h) => `13 ${h}:00`), '14 10:00', '14 11:00', ...Array.from({ length: 12 }, (_, i) => `19 ${8 + Math.floor(i / 2)}:${i % 2 ? 30 : '00'}`)];
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: '', stretches: [], full_days: [], sessions: held.filter((s) => s.start_at >= from && s.start_at < to) }) as never);
  api.listMySessions.mockImplementation(async (_n, o) => (o?.scope === 'past' ? [] : held.filter((s) => o?.status?.includes(s.status))));
  api.getOpenSlots.mockImplementation(async () => ({ coach_id: 'coach-1', timezone: 'UTC', generated_at: '', slots: open.map((at) => ({ start_at: iso(at), end_at: iso(at) })) }));
  api.getSession.mockImplementation(async (id) => held.find((s) => s.id === id)!);
  api.rescheduleSession.mockImplementation(async (id, { start_at, end_at }) => take(id, { start_at, end_at }));
  api.getAvailability.mockResolvedValue([]);
  api.listSessionTypes.mockResolvedValue([]);
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
  said = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
});
afterEach(async () => { await cleanup(); clients.forEach((c) => c.clear()); clients = []; jest.restoreAllMocks(); jest.clearAllMocks(); jest.useRealTimers(); });

const wait = (ms = 0) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const plain = (words: string) => words.replace(/\u00A0/g, ' ');
const drawn = (p: Part | string): string => (typeof p === 'string' ? plain(p) : (p.children ?? []).map(drawn).join(''));
const hidden = { includeHiddenElements: true };

/** The page on a phone with `room` points between the bar and the tabs of the app. */
async function mount(width = 390, room = 659, fontScale = 1) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity }, mutations: { retry: false } } });
  clients.push(client);
  let bar: (() => React.ReactNode) | undefined;
  const navigation = { addListener: () => () => undefined, setOptions: (o: { headerLeft?: () => React.ReactNode }) => { bar = o.headerLeft; }, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }) };
  let [scroll, moves] = [0, 0];
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  const lay = () => onPhone([view.toJSON() as unknown as Part], size);
  const id = (testID: string) => lay().find((p) => p.part.props.testID === testID)!;
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y?: number }) => {
    if (o.y === undefined) return; // the row of days
    const parts = lay();
    const list = parts.findIndex((p) => p.part.props.testID === 'coach-calendar');
    [scroll, moves] = [Math.max(0, Math.min(o.y, parts[list + 1].height - room)), moves + 1];
    (parts[list].part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } });
  }) as never);
  type Inst = { props: Record<string, unknown> };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: Inst, to: Inst, done: (...at: number[]) => void) {
    const [a, b] = [this, to].map(({ props }) => lay().find((p) => p.part.type === 'View' && (props.testID ? p.part.props.testID === props.testID : p.part.props.onLayout === props.onLayout))!);
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  const heard = new Map<string, string>();
  /** What the phone tells after it has laid out, each part whose place has changed. */
  const tell = () => act(async () => {
    const seen = new Set<string>();
    lay().forEach((p, i, all) => {
      const up = all.find((q) => (q.part.children ?? []).includes(p.part));
      const key = String(p.part.props.testID ?? `in ${up?.part.props.testID ?? ''} ${up?.part.children?.indexOf(p.part)}`);
      if (!p.part.props.onLayout) return;
      seen.add(key);
      const layout = { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height };
      if (heard.get(key) !== JSON.stringify(layout)) { heard.set(key, JSON.stringify(layout)); (p.part.props.onLayout as (e: object) => void)({ nativeEvent: { layout } }); }
    });
    for (const key of heard.keys()) if (!seen.has(key)) heard.delete(key);
  });
  await wait();
  const press = async (testID: string) => { await fireEvent.press(view.getByTestId(testID)); await wait(500); };
  const box = () => view.queryByTestId('calendar-open') ?? view.queryByTestId('coach-agenda-jordan');
  const go = () => view.getByTestId('coach-move-send-jordan').props;
  return {
    view, lay, id, tell, press, box, go, at: () => scroll, moves: () => moves,
    texts: () => { const all = box(); return all ? within(all).queryAllByText(/./, hidden).map((n) => plain([n.props.children].flat(9).join(''))) : []; },
    labels: () => within(box()!).getAllByRole('button').map((n) => n.props.accessibilityLabel),
    move: async () => { await press('calendar-row-jordan'); await press('coach-move-session-jordan'); },
    /** A day and a time of the list. */
    choose: async (day: number, time: string) => { await press(`time-day-2027-01-${day}`); await press(`time-${iso(`${day} ${time}`)}`); },
    /** A moment by the phone's own calendar and wheels. */
    wheels: async (to: string | Date) => {
      await press('time-other');
      for (let i = 0; i < 2; i++) { await act(async () => view.getByTestId('time-wheels').props.onValueChange({}, typeof to === 'string' ? jan(to) : to)); await press('time-wheels-done'); }
    },
    send: async () => { await fireEvent.press(view.getByTestId('coach-move-send-jordan')); await wait(500); },
    foot: () => within(view.getByTestId('move-foot')).queryAllByText(/./, hidden).map((n) => plain(String(n.props.children))),
    row: (name = 'jordan') => plain(view.getByTestId(`calendar-row-${name}`).props.accessibilityLabel),
    /** Whether it stands there: never the element itself, which no failing case could print. */
    there: (testID: string) => !!view.queryByTestId(testID), opened: () => !!box(),
    /** The arrows of the bar: 0 a week back, 1 a week on. */
    turn: (arrow: 0 | 1) => act(async () => { (bar?.() as { props: { children: { props: { onPress: () => void } }[] } }).props.children[arrow].props.onPress(); await jest.advanceTimersByTimeAsync(0); }),
  };
}
const bodies = () => api.rescheduleSession.mock.calls.map(([, input]) => input);
const TUE = { start_at: iso('19 10:00'), end_at: iso('19 11:00'), expected_start_at: iso('13 13:00') };

describe('1, 2: the door, and what it opens', () => {
  it.each<[string, Partial<CoachingSession>, boolean]>([
    ['confirmed, and the server lets it be moved', {}, true], ['the server does not', { reschedulable: false }, false], ['an older server says nothing of it', { reschedulable: undefined }, false],
    ['it waits for its call link', { status: 'pending_provider' }, false], ['it is under way', { start_at: iso('13 9:30'), end_at: iso('13 10:30') }, false],
  ])('1: %s', async (_name, over, there) => {
    held = [session(over)];
    const p = await mount();
    await p.press('calendar-row-jordan');
    expect(p.labels()).toEqual(['Save call link for Strength session', ...(there ? ['Move Strength session'] : []), 'Cancel Strength session']);
  });

  it('2: the moving stands in the place of the link and the buttons, nothing is chosen, "Keep it" brings them back with a half typed link, and a closed row forgets the choice', async () => {
    const p = await mount();
    await p.press('calendar-row-jordan');
    await fireEvent.changeText(p.view.getByTestId('coach-call-link-jordan'), 'https://meet.exam');
    await p.press('coach-move-session-jordan');
    expect(p.texts()).toEqual(['Now Wed, 1:00 PM', 'Today', 'Tomorrow', 'Tue 19', '2:00 PM', '3:00 PM', '4:00 PM', 'Pick any other time', 'Pick a time', 'Jordan will be told.', 'Keep it at 1:00 PM']); // 1:00 PM, its own start, is open and not offered
    expect(p.go().accessibilityState).toMatchObject({ disabled: true });
    await p.send();
    await p.choose(19, '10:00');
    expect([p.foot()[0], p.go().accessibilityState.disabled]).toEqual(['Move to Tue 10:00 AM', false]);
    await p.press('coach-move-keep-jordan');
    expect([p.labels().length, p.view.getByTestId('coach-call-link-jordan').props.value]).toEqual([3, 'https://meet.exam']);
    await p.press('calendar-row-jordan');
    await p.move();
    expect([p.foot()[0], bodies()]).toEqual(['Pick a time', []]);
  });

  it.each<[string, Partial<CoachingSession>, string, number]>([
    ['its kind', {}, 'kind-60', 60], ['a kind that is archived', { session_type: { ...KIND, archived: true } }, '', 60], ['no kind', { session_type: null }, '', 60],
    ['25 minutes, not the length of its kind', { end_at: iso('13 13:25') }, '', 25],
  ])('2, 3: %s: the open times are asked for by its own length, and it keeps that length', async (_name, over, sessionTypeId, durationMinutes) => {
    held = [session(over)];
    const p = await mount();
    await p.move();
    expect(api.getOpenSlots).toHaveBeenLastCalledWith('coach-1', expect.objectContaining({ sessionTypeId, durationMinutes }));
    await p.choose(19, '10:00');
    await p.send();
    expect(bodies()).toEqual([{ ...TUE, end_at: new Date(+jan('19 10:00') + durationMinutes * 60_000).toISOString() }]);
  });

  it('2: a client without a name is "Your client"', async () => {
    held = [session({ client_name: 'jordan@example.com' })];
    const p = await mount();
    await p.move();
    expect(p.foot()).toContain('Your client will be told.');
  });
});

describe('3: the move', () => {
  it('3: ten presses are one request; the row closes, the page stays, the row stands at its new place before the week is read again and says from where', async () => {
    const p = await mount();
    await p.press('calendar-row-jordan');
    await fireEvent.changeText(p.view.getByTestId('coach-call-link-jordan'), 'https://meet.exam');
    await p.press('coach-move-session-jordan');
    await p.choose(14, '10:00');
    let done: (s: CoachingSession) => void = () => undefined;
    api.rescheduleSession.mockImplementation(() => new Promise((ok) => { done = ok; }));
    api.getCoachCalendar.mockImplementation(() => new Promise(() => undefined));
    for (let i = 0; i < 10; i++) await p.send();
    expect([p.go().accessibilityState, p.view.getByTestId('coach-move-keep-jordan').props.accessibilityState.disabled]).toEqual([{ disabled: true, busy: true }, true]);
    const before = p.moves();
    await act(async () => done(session()));
    await wait();
    expect([bodies(), p.opened(), p.row(), p.moves() - before]).toEqual([[{ start_at: iso('14 10:00'), end_at: iso('14 11:00'), expected_start_at: iso('13 13:00') }],
      false, 'Thu 14, 10:00 AM, Jordan, Strength session, Moved by you from Wed, no call link yet', 0]);
    expect(said.mock.calls).toEqual([['Moved to Thursday, January 14 at 10:00 AM.']]);
    await p.press('calendar-row-jordan');
    expect(p.view.getByTestId('coach-call-link-jordan').props.value).toBe('https://meet.exam');
  });

  it('3: to another week: the row stays where it stood and says where the session is now, and that week has it', async () => {
    const p = await mount();
    await p.turn(1);
    expect(p.there('calendar-row-jordan')).toBe(false);
    await p.turn(0);
    await p.move();
    await p.choose(19, '10:00');
    api.getCoachCalendar.mockImplementation(() => new Promise(() => undefined));
    await p.send();
    expect([bodies(), p.opened(), p.row()]).toEqual([[TUE], false, 'Jordan, Strength session, Moved to Tue, Jan 19, 10:00 AM.']);
    expect(said.mock.calls).toEqual([['Moved to Tuesday, January 19 at 10:00 AM.']]);
    await p.turn(1);
    expect(p.row()).toBe('Tue 19, 10:00 AM, Jordan, Strength session, Moved by you from Wed, no call link yet');
  });

  it('3: on Day: to another day its block stays at the old hour, quiet, with these words under it; within the day it stands at the new one', async () => {
    const p = await mount();
    await p.press('calendar-tab-day');
    await p.move();
    await p.press(`time-${iso('13 15:00')}`);
    await p.send();
    expect([p.opened(), p.there('calendar-day-answer'), p.row()]).toEqual([false, false, expect.stringMatching(/^3:00 to 4:00 PM, Jordan|3:00 PM/)]);
    await p.move();
    await p.choose(14, '11:00');
    await p.send();
    await wait(61_000); // and when the week has been read again
    expect(p.row()).toMatch(/Moved to Thu, Jan 14, 11:00 AM\.$/);
    expect(within(p.view.getByTestId('calendar-day-answer')).getByText('Moved to Thu, Jan 14, 11:00 AM.', hidden)).toBeTruthy();
    expect(p.view.getByTestId('calendar-row-jordan').props.accessibilityRole).toBeUndefined(); // no button any more
  });
});

describe('3, 4: attacks', () => {
  it('3: while the wheels stand open over an older choice the button says that one, and sends it', async () => {
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.press('time-other');
    await act(async () => p.view.getByTestId('time-wheels').props.onValueChange({}, jan('20 9:00')));
    expect(p.foot()[0]).toBe('Move to Tue 10:00 AM');
    await p.send();
    expect(bodies()).toEqual([TUE]);
  });

  it('3: a coach without hours moves it with the wheels, into the night the clocks go forward: the hour stays an hour; its own start is no choice', async () => {
    open = [];
    const p = await mount();
    await p.move();
    await p.wheels('13 13:00');
    expect(p.foot()[0]).toBe('Pick a time');
    await p.wheels(new Date(2027, 2, 14, 1, 30));
    await p.send();
    expect(bodies()).toEqual([{ start_at: '2027-03-14T06:30:00.000Z', end_at: '2027-03-14T07:30:00.000Z', expected_start_at: iso('13 13:00') }]);
    expect(p.row()).toBe('Jordan, Strength session, Moved to Sun, Mar 14, 1:30 AM.');
  });

  it('3: two rows one after the other, and Requests opened meanwhile: each move is sent once and each is told', async () => {
    const done: (() => void)[] = [];
    api.rescheduleSession.mockImplementation((id, { start_at, end_at }) => new Promise((ok) => { done.push(() => ok(take(id, { start_at, end_at }))); }));
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    await p.press('calendar-row-leo');
    await p.press('coach-move-session-leo');
    await p.press(`time-${iso('13 16:00')}`);
    await p.press('coach-move-send-leo');
    await p.press('calendar-tab-requests');
    for (const end of done) { await act(async () => end()); await wait(); }
    expect(api.rescheduleSession.mock.calls.map(([id]) => id)).toEqual(['jordan', 'leo']);
    expect(said.mock.calls.flat()).toEqual(['Moved to Thursday, January 14 at 10:00 AM.', 'Moved to Wednesday, January 13 at 4:00 PM.']);
    await p.press('calendar-tab-week');
    expect([p.opened(), p.row()]).toEqual([false, expect.stringContaining('Thu 14, 10:00 AM')]);
  });
});

describe('4: when it does not work', () => {
  const NOT = 'It was not moved. Try again.';
  const DROPPED = 'The connection dropped. Reconnect to see whether it was moved.';
  const MOVED = 'Jordan moved this session a moment ago. Look at the new time, then choose again.';

  it('4: a time of the list that was just taken: its words over the button, the time dim, nothing chosen, the open times read again; picked once more with the wheels it is sent again and says so again', async () => {
    api.rescheduleSession.mockRejectedValue(refused(409, 'SLOT_TAKEN'));
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    const reads = api.getOpenSlots.mock.calls.length;
    await p.send();
    expect(p.foot().slice(0, 2)).toEqual(['10:00 AM was just taken. Pick a different time.', 'Pick a time']);
    expect(said.mock.calls).toEqual([['10:00 AM was just taken. Pick a different time.']]);
    expect(p.view.getByLabelText('10:00 AM, just taken').props.accessibilityState).toMatchObject({ disabled: true, checked: false });
    expect(api.getOpenSlots.mock.calls.length).toBe(reads + 1);
    await p.wheels('19 10:00');
    expect(p.foot()[0]).toBe('Move to Tue 10:00 AM');
    await p.send();
    expect([p.foot()[0], bodies()]).toEqual(['10:00 AM was just taken. Pick a different time.', [TUE, TUE]]);
    await p.press(`time-${iso('19 11:00')}`);
    expect(p.foot()[0]).toBe('Move to Tue 11:00 AM'); // another time: the words go
  });

  it('4: a moment of the wheels at which another session is', async () => {
    api.rescheduleSession.mockRejectedValue(refused(409, 'SLOT_TAKEN'));
    const p = await mount();
    await p.move();
    await p.wheels('26 9:00');
    expect(p.foot()[0]).toBe('Move to Tue, Jan 26, 9:00 AM');
    await p.send();
    expect([p.foot().slice(0, 2), !!p.view.getByLabelText('Tue, Jan 26, 9:00 AM, just taken')]).toEqual([['Another session is there. Pick a different time.', 'Pick a time'], true]);
  });

  it.each<[string, string, Partial<CoachingSession>, string, string]>([
    ['the client moved it meanwhile', 'client', {}, '14 11:00', MOVED], ['to another week', 'client', {}, '20 9:00', MOVED],
    ['the coach did, on another phone', 'coach', {}, '14 11:00', 'This session was moved a moment ago. Look at the new time, then choose again.'],
    ['the client asks for another time', 'client', { status: 'requested' }, '14 11:00', 'Jordan moved this session a moment ago. Look at the new time.'],
  ])('4: %s: the words, its new time, and the next press goes by that time', async (_name, by, over, to, words) => {
    api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    const p = await mount();
    await p.press('calendar-tab-day'); // the hardest place: the row in hand does not follow to another day
    await p.move();
    await p.choose(19, '10:00');
    take('jordan', { start_at: iso(to), end_at: new Date(+jan(to) + 3_600_000).toISOString() }, by as 'client');
    held = held.map((s) => ({ ...s, ...over }));
    const reads = api.getCoachCalendar.mock.calls.length;
    await p.send();
    expect([p.foot().slice(0, 2), p.texts()[0]]).toEqual([[words, 'Pick a time'], to === '14 11:00' ? 'Now Thu, 11:00 AM' : 'Now Wed, Jan 20, 9:00 AM']);
    expect(api.getCoachCalendar.mock.calls.length).toBeGreaterThan(reads);
    if (over.status) return;
    await p.choose(19, '10:00');
    await p.send();
    expect(bodies()[1]).toEqual({ ...TUE, expected_start_at: iso(to) });
  });

  it('4: on Week its row goes to its new day, and the moving stays open in it, with the words over the button', async () => {
    api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    take('jordan', { start_at: iso('14 11:00'), end_at: iso('14 12:00') }, 'client');
    await p.send();
    expect([p.row(), p.texts()[0], p.foot().slice(0, 2)]).toEqual([expect.stringMatching(/^Thu 14, 11:00 AM, Jordan, .*Moved by Jordan from Wed/), 'Now Thu, 11:00 AM', [MOVED, 'Pick a time']]);
    await p.choose(19, '10:00');
    await p.send();
    expect([bodies()[1], p.row()]).toEqual([{ ...TUE, expected_start_at: iso('14 11:00') }, expect.stringContaining('Moved to Tue, Jan 19, 10:00 AM.')]);
    await p.press('calendar-row-leo');
    expect(p.labels()).toContain('Move Check-in call'); // another row opens with its buttons
  });

  it('4: the client moves it between the look and the press: the row has the new time, and goes by it', async () => {
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    take('jordan', { start_at: iso('13 15:00'), end_at: iso('13 16:00') }, 'client');
    await wait(61_000);
    expect([p.texts()[0], p.foot()[0]]).toEqual(['Now Wed, 3:00 PM', 'Move to Tue 10:00 AM']);
    await p.send();
    expect(bodies()).toEqual([{ ...TUE, expected_start_at: iso('13 15:00') }]);
  });

  it.each<[string, () => Error]>([['no answer came', offline], ['the server broke off', () => refused(500)]])('4: %s after the server had moved it: the session is read, never sent again, and all goes on as if it had come', async (_name, how) => {
    api.rescheduleSession.mockImplementation(async (id, { start_at, end_at }) => { take(id, { start_at, end_at }); throw how(); });
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    expect([p.opened(), p.row(), bodies().length, said.mock.calls]).toEqual([false, 'Thu 14, 10:00 AM, Jordan, Strength session, Moved by you from Wed, no call link yet', 1, [['Moved to Thursday, January 14 at 10:00 AM.']]]);
  });

  it('4: before the server had moved it: "Try again", and the button works', async () => {
    api.rescheduleSession.mockRejectedValueOnce(offline());
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    expect([p.foot().slice(0, 2), bodies().length]).toEqual([[NOT, 'Move to Thu 10:00 AM'], 1]);
    await p.send();
    expect([p.opened(), bodies().length]).toEqual([false, 2]);
  });

  it('4: nor can the session be read: Try again reads and does not move; another time chosen meanwhile is sent with the old start', async () => {
    api.rescheduleSession.mockImplementationOnce(async (id, { start_at, end_at }) => { take(id, { start_at, end_at }); throw offline(); });
    api.getSession.mockRejectedValue(offline());
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    expect(p.foot().slice(0, 2)).toEqual([DROPPED, 'Try again']);
    await p.send();
    expect([p.foot().slice(0, 2), bodies().length, api.getSession.mock.calls.length]).toEqual([[DROPPED, 'Try again'], 1, 2]);
    await p.press(`time-${iso('14 11:00')}`);
    expect(p.foot()[0]).toBe('Move to Thu 11:00 AM');
    await p.press(`time-${iso('14 10:00')}`);
    api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SESSION_MOVED'));
    api.getSession.mockImplementation(async (id) => held.find((s) => s.id === id)!);
    await p.send(); // the first one was taken: the session stands where it should
    expect([p.opened(), p.row()]).toEqual([false, expect.stringContaining('Thu 14, 10:00 AM')]);
  });

  it.each([
    ['SESSION_IN_PAST', 400, 'Pick a time at least 5 minutes from now.'], ['BEYOND_BOOKING_HORIZON', 400, 'Pick a date within the next year.'],
    ['CALENDAR_BUSY', 503, 'Your calendar is busy saving other changes right now. Wait a few seconds, then try again.'], ['NOT_SESSION_PARTICIPANT', 403, 'This session belongs to another coach, so you cannot move it.'],
    ['SESSION_NOT_ACTIVE', 409, 'This session is no longer active, so it can no longer be moved.'],
  ])('4: %s, in its own words, sent once and not read', async (code, status, words) => {
    api.rescheduleSession.mockRejectedValue(refused(status, code));
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    expect([p.foot().slice(0, 2), bodies().length, api.getSession.mock.calls.length]).toEqual([[words, 'Move to Thu 10:00 AM'], 1, 0]);
    for (const one_ of ['SESSION_STARTED', 'SESSION_STATE_CHANGED', 'SESSION_NOT_FOUND', code]) expect(calendarErrorMessage(refused(status, one_), 'move the session', 'coach', 'move')).not.toMatch(/Refresh/);
  });

  it('4: it begins while the card stands open: the buttons are back, without the door; a refusal that comes then is said there', async () => {
    jest.setSystemTime(jan('13 12:58'));
    let no: (e: Error) => void = () => undefined;
    api.rescheduleSession.mockImplementation(() => new Promise((_ok, fail) => { no = fail; }));
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.send();
    await wait(150_000);
    expect(p.labels()).toEqual(['Save call link for Strength session', 'Cancel Strength session']);
    await act(async () => no(refused(409, 'SESSION_STARTED')));
    await wait();
    expect(p.texts()).toContain('This session has already started, so it can no longer be moved.');
  });

  it('4: a refusal is not lost when the row was closed meanwhile, and is over once the moving is opened again', async () => {
    let no: (e: Error) => void = () => undefined;
    api.rescheduleSession.mockImplementation(() => new Promise((_ok, fail) => { no = fail; }));
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.send();
    await p.press('calendar-row-jordan');
    await p.press('calendar-row-leo');
    await act(async () => no(refused(409, 'SLOT_TAKEN')));
    await wait();
    expect(p.view.getByTestId('calendar-refused').props.children).toBe('10:00 AM was just taken. Pick a different time.');
    await p.move();
    expect([p.foot()[0], p.there('calendar-refused')]).toEqual(['Pick a time', false]);
  });
});

it('6: the older list, of a server without the week: the same part in the card, and its words stay in it', async () => {
  held = [session(), one('Nina Ortiz', 'Check-in call', '13 15:30', '13 16:00', { ...asks('13 14:30'), reschedulable: true })];
  api.getCoachCalendar.mockRejectedValue(refused(404));
  const p = await mount();
  expect(p.view.getAllByLabelText(/^Move /)).toHaveLength(1); // not for a request
  await p.press('coach-move-session-jordan');
  await p.choose(14, '10:00');
  api.rescheduleSession.mockRejectedValueOnce(refused(409, 'SLOT_TAKEN'));
  await p.send();
  expect(p.foot()[0]).toBe('10:00 AM was just taken. Pick a different time.');
  await p.press(`time-${iso('14 11:00')}`);
  await p.send();
  expect(p.labels()).toHaveLength(3);
  expect(p.texts()).toContain('Moved to Thu, Jan 14, 11:00 AM.');
});

describe('on the phone', () => {
  // Between the bar and the tabs of the app: 375 by 667, 390 by 844, and the smallest one with large text.
  const ROOMS = (['calendar-tab-week', 'calendar-tab-day'] as const).flatMap((tab) => ([[375, 543, 1], [375, 543, 1.3], [390, 659, 1], [320, 444, 1.3]] as const).map((size) => [tab, ...size] as const));
  const end = (p: Placed) => p.y + p.height;

  it.each(ROOMS)('4: %s, %i wide with room %i, text at %d: the refusal stands in sight right over the button, and nothing the coach opens or chooses moves the page away', async (tab, width, room, fontScale) => {
    const p = await mount(width, room, fontScale);
    await p.press(tab);
    await p.tell();
    await p.press('calendar-row-jordan');
    await p.tell();
    await p.press('coach-move-session-jordan');
    await p.tell();
    const top = p.id('coach-move-jordan');
    expect([top.y - p.at() >= 0, top.y - p.at() < room / 2]).toEqual([true, true]);
    if (tab === 'calendar-tab-day') expect(p.view.getByTestId('coach-calendar').props.stickyHeaderIndices).toEqual([]);
    await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
    const before = p.moves();
    await p.choose(19, '10:00');
    await p.tell();
    await p.press('time-more');
    await p.tell();
    await p.press('time-other');
    await p.tell();
    expect(p.moves()).toBe(before);
    // The phone's own calendar, the button it opened from and Done have room together.
    if (width === 375) expect(end(p.id('time-wheels-done')) - p.id('time-other').y).toBeLessThanOrEqual(room);
    await p.press('time-other');
    api.rescheduleSession.mockRejectedValue(refused(409, 'SLOT_TAKEN'));
    await p.send();
    await p.tell();
    const [words, button] = [p.id('move-said'), p.id('coach-move-send-jordan')];
    expect([words.y - p.at() >= 0, end(words) <= button.y, end(button) - p.at() <= room]).toEqual([true, true, true]);
    await p.press('coach-move-keep-jordan');
    if (tab === 'calendar-tab-day') expect(p.view.getByTestId('coach-calendar').props.stickyHeaderIndices).toEqual([2]);
  });

  it('a second tap never sends: right after a touch among the times the button lies under a cover, as does all of it when it has just opened', async () => {
    const p = await mount();
    await p.press('calendar-row-jordan');
    await fireEvent.press(p.view.getByTestId('coach-move-session-jordan'));
    const covered = (testID: string) => {
      const b = p.id(testID);
      return p.lay().some((c) => !!c.part.props.onStartShouldSetResponder && !c.part.props.accessibilityRole && (StyleSheet.flatten(c.part.props.style as object) as { position?: string }).position === 'absolute' && c.y <= b.y && end(c) >= end(b) - 0.01);
    };
    await wait(100);
    expect([covered('time-other'), covered('coach-move-send-jordan')]).toEqual([true, true]);
    await wait(400);
    expect(covered('time-other')).toBe(false);
    await p.wheels('14 10:00');
    await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd'); // the finger leaves Done
    expect([covered('time-other'), covered('coach-move-send-jordan')]).toEqual([false, true]);
    await wait(400);
    expect(covered('coach-move-send-jordan')).toBe(false);
  });

  it.each([320, 375, 390].flatMap((width) => [1, 1.3, 2].map((scale) => [width, scale] as const)))('%i wide, text at %d: every word is whole and every button is 44 or more', async (width, scale) => {
    const p = await mount(width, 700, scale);
    await p.move();
    await p.wheels('26 10:00');
    expect(p.view.getByText('Move to Tue, Jan 26, 10:00 AM').props.children).toMatch(/ 10:00\u00A0AM$/); // the clock never breaks in two
    api.rescheduleSession.mockRejectedValueOnce(offline());
    api.getSession.mockRejectedValueOnce(offline());
    for (const label of ['Move to Tue, Jan 26, 10:00 AM', 'Try again']) {
      const parts = p.lay();
      const all = parts.filter((q) => q.x >= 40 && q.y >= p.id('coach-move-jordan').y && end(q) <= end(p.id('coach-move-jordan')) + 0.5);
      expect(p.go().accessibilityLabel).toBe(label);
      const days = p.id('time-days'); // that row slides sideways
      for (const text of all.filter((q) => q.part.type === 'Text' && drawn(q.part) && (end(q) <= days.y || q.y >= end(days)))) {
        const [whole] = onPhone([{ ...text.part, props: { ...text.part.props, numberOfLines: undefined } }], { width: Math.ceil(text.width), height: 700, fontScale: scale }).filter((q) => q.part.type === 'Text');
        expect([drawn(text.part), whole.height <= text.height + 0.5, text.x + text.width <= width - 40 + 0.5]).toEqual([drawn(text.part), true, true]);
      }
      for (const b of all.filter((q) => q.part.props.accessibilityRole === 'button')) expect([b.part.props.accessibilityLabel, b.height >= 43.99]).toEqual([b.part.props.accessibilityLabel, true]);
      await p.send();
    }
  });
});

describe('FIX ROUND 1: the answer to a move that was taken', () => {
  type P = Awaited<ReturnType<typeof mount>>;
  const answers = (p: P) => p.lay().filter((q) => q.part.type === 'Text' && /^Moved to /.test(drawn(q.part)));
  /** Every "Moved to" of the page, drawn or in what a row says. */
  const told = (p: P) => [...answers(p).map((q) => drawn(q.part)), ...(p.there('calendar-row-jordan') ? [p.row()] : [])].flatMap((words) => words.match(/Moved to [^.]*\./) ?? []);
  /** Wednesday to Saturday, so many sessions a day besides Jordan's. */
  const week = (many: number) => [13, 14, 15, 16].flatMap((d) => [10, 11, 14, 15, 16, 17].slice(0, many)
    .map((h) => one('Ana Reed', 'Check-in call', `${d} ${h}:00`, `${d} ${h}:30`, { id: `ana-${d}-${h}`, reschedulable: true })));

  it.each([[375, 543, 1], [375, 543, 1.3], [390, 659, 1]].flatMap((size) => ([['13', 14], ['13', 15], ['13', 16], ['16', 14], ['15', 13]] as const)
    .flatMap((days) => [2, 3, 5, 6].map((many) => [...size, ...days, many] as [number, number, number, string, number, number]))))(
    '1: %i wide with room %i, text at %d, from Jan %s to Jan %i, %i others a day: once, in grey, under the row at its new place, and both whole on the screen', async (width, room, scale, from, to, many) => {
      held = [...week(many), session({ start_at: iso(`${from} 13:00`), end_at: iso(`${from} 14:00`) })];
      open = ['13 12:30', '14 12:30', '15 12:30', '16 12:30'];
      const p = await mount(width, room, scale);
      await p.tell();
      await p.press('calendar-row-jordan'); await p.tell();
      await p.press('coach-move-session-jordan'); await p.tell();
      await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
      await p.choose(to, '12:30');
      await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd'); await p.tell();
      // The coach slides the page as far as it takes to see the button.
      const button = p.id('coach-move-send-jordan');
      if (button.y + button.height + 16 > p.at() + room) await act(async () => (ScrollView.prototype.scrollTo as unknown as (o: { y: number }) => void)({ y: button.y + button.height + 16 - room }));
      await p.send(); await p.tell(); await wait(500); await p.tell();
      const parts = p.lay();
      const top = Math.min(p.at(), Math.max(0, parts[parts.findIndex((q) => q.part.props.testID === 'coach-calendar') + 1].height - room)); // a page that has become shorter stops at its end
      const seen = (q: Placed) => q.y >= top - 0.5 && q.y + q.height <= top + room + 0.5;
      const [row, said_] = [p.id('calendar-row-jordan'), answers(p)];
      expect(said_.map((q) => [drawn(q.part), (StyleSheet.flatten(q.part.props.style as object) as { color?: string }).color, q.y >= row.y + row.height - 0.5, seen(q)]))
        .toEqual([[`Moved to ${['Wed', 'Thu', 'Fri', 'Sat'][to - 13]}, Jan ${to}, 12:30 PM.`, cardStyles.grey.color, true, true]]);
      expect([seen(row), p.row()]).toEqual([true, expect.stringContaining(`Moved by you from ${['Wed', 'Thu', 'Fri', 'Sat'][Number(from) - 13]}`)]);
    });

  // LS round 2, C1 (COACH-MONTH-M). As many lines before as after, so the lower part of the row tells the phone nothing new when the row changes its place.
  it.each([[14, 16], [16, 14]])('1: moved before, and the phone tells its layout before the week in hand has the new time: from Jan %i to Jan %i row and words are whole on the screen', async (from, to) => {
    held = [...week(5), session({ ...LINK, moved_by_role: 'client', moved_from_start_at: iso('11 9:00'), start_at: iso(`${from} 13:00`), end_at: iso(`${from} 14:00`) })];
    open = [`${to} 12:30`];
    let done: () => void = () => undefined;
    api.rescheduleSession.mockImplementation((id, { start_at, end_at }) => new Promise((ok) => { done = () => ok(take(id, { start_at, end_at })); }));
    const [p, room] = [await mount(390, 659), 659];
    await p.tell();
    for (const testID of ['calendar-row-jordan', 'coach-move-session-jordan']) { await p.press(testID); await p.tell(); }
    await fireEvent(p.view.getByTestId('time-choice'), 'touchStart');
    await p.choose(to, '12:30');
    await fireEvent(p.view.getByTestId('time-choice'), 'touchEnd'); await p.tell();
    const button = p.id('coach-move-send-jordan');
    await act(async () => (ScrollView.prototype.scrollTo as unknown as (o: { y: number }) => void)({ y: Math.max(p.at(), button.y + button.height + 16 - room) }));
    await p.send(); await p.tell();
    await act(async () => done()); await p.tell(); // drawn with the answer, the row still at its old place
    await wait(500); await p.tell();
    const parts = p.lay();
    const top = Math.min(p.at(), Math.max(0, parts[parts.findIndex((q) => q.part.props.testID === 'coach-calendar') + 1].height - room));
    const seen = (q: Placed) => q.y >= top - 0.5 && q.y + q.height <= top + room + 0.5;
    expect([seen(p.id('calendar-row-jordan')), answers(p).map((q) => [drawn(q.part), seen(q)])]).toEqual([true, [[`Moved to ${to === 16 ? 'Sat' : 'Thu'}, Jan ${to}, 12:30 PM.`, true]]]);
  });

  it.each(['calendar-tab-week', 'calendar-tab-day'] as const)('1, 3: %s: the answer comes a moment before the week in hand has the new time, and is not taken for an old one', async (tab) => {
    let done: () => void = () => undefined;
    api.rescheduleSession.mockImplementation((id, { start_at, end_at }) => new Promise((ok) => { done = () => ok(take(id, { start_at, end_at })); }));
    const p = await mount();
    await p.press(tab);
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    await act(async () => done()); // no timer runs: the page draws with the week as it was
    await wait(500);
    expect(new Set(told(p))).toEqual(new Set(['Moved to Thu, Jan 14, 10:00 AM.']));
  });

  const AGAIN: [string, () => void, string | null][] = [
    ['the client moves it again', () => take('jordan', { start_at: iso('15 11:00'), end_at: iso('15 12:00') }, 'client'), 'Moved by Jordan from Thu'],
    ['the coach does, on another phone', () => take('jordan', { start_at: iso('15 11:00'), end_at: iso('15 12:00') }), 'Moved by you from Thu'],
    ['the client moves it to another week', () => take('jordan', { start_at: iso('20 9:00'), end_at: iso('20 10:00') }, 'client'), null],
    ['it is cancelled', () => { held = held.map((s) => (s.id === 'jordan' ? { ...s, status: 'canceled' } : s)); }, null],
  ];
  it.each((['calendar-tab-week', 'calendar-tab-day'] as const).flatMap((tab) => AGAIN.map((one_) => [tab, ...one_] as const)))(
    '3: %s: it stands while it is true; %s: it is gone, and never comes back', async (tab, _name, then, words) => {
      const p = await mount();
      await p.press(tab);
      await p.move();
      await p.choose(14, '10:00');
      await p.send();
      await wait(61_000); // the week was read again and says the same
      expect(told(p)).toEqual(['Moved to Thu, Jan 14, 10:00 AM.', ...(tab === 'calendar-tab-day' ? ['Moved to Thu, Jan 14, 10:00 AM.'] : [])]); // on Day the block says it aloud, the card under it shows it
      then();
      await wait(61_000);
      expect(told(p)).toEqual([]);
      if (tab === 'calendar-tab-week') expect(p.there('calendar-row-jordan') ? p.row() : null).toEqual(words && expect.stringContaining(words));
      else expect([p.there('calendar-row-jordan'), p.there('calendar-day-answer')]).toEqual([false, false]); // today has no block of it any more
      held = held.map((s) => (s.id === 'jordan' ? { ...s, status: 'scheduled', start_at: iso('14 10:00'), end_at: iso('14 11:00') } : s));
      await wait(61_000);
      expect(told(p)).toEqual([]);
    });

  it('3: the client brings it back from another week: the old answer is gone', async () => {
    const p = await mount();
    await p.move();
    await p.choose(19, '10:00');
    await p.send();
    expect(told(p)).toEqual(['Moved to Tue, Jan 19, 10:00 AM.', 'Moved to Tue, Jan 19, 10:00 AM.']);
    take('jordan', { start_at: iso('15 11:00'), end_at: iso('15 12:00') }, 'client');
    await wait(61_000);
    expect([told(p), p.row()]).toEqual([[], expect.stringMatching(/^Fri 15, 11:00 AM.*Moved by Jordan from Tue/)]);
  });

  it('3: the coach moves it once more, or cancels it: only what came last stands there', async () => {
    const p = await mount();
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    expect(told(p)).toEqual(['Moved to Thu, Jan 14, 10:00 AM.']);
    await p.move();
    expect(told(p)).toEqual([]); // the row is open again
    await p.press(`time-${iso('13 16:00')}`);
    await p.send();
    expect([told(p), bodies()[1].expected_start_at]).toEqual([['Moved to Wed, Jan 13, 4:00 PM.'], iso('14 10:00')]);
    const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    api.cancelSession.mockImplementation(async (id) => { held = held.map((s) => (s.id === id ? { ...s, status: 'canceled' } : s)); return held.find((s) => s.id === id)!; });
    await p.press('calendar-row-jordan');
    await p.press('coach-cancel-session-jordan');
    await act(async () => { ask.mock.calls[0][2]?.[1].onPress?.(); });
    await wait(500);
    expect([told(p), p.row()]).toEqual([[], expect.stringContaining('Session cancelled in TGP.')]);
    expect(p.lay().some((q) => q.part.type === 'Text' && /^Moved /.test(drawn(q.part)))).toBe(false);
  });

  it('3: in the week after, moved to a time of this week: its old row keeps saying so, whatever else is read', async () => {
    held = [session({ start_at: iso('19 13:00'), end_at: iso('19 14:00') })];
    const p = await mount();
    await p.turn(1); await wait(500);
    await p.move();
    await p.choose(14, '10:00');
    await p.send();
    await wait(61_000);
    expect(new Set(told(p))).toEqual(new Set(['Moved to Thu, Jan 14, 10:00 AM.']));
  });

  it('2: a short one on Day has one line: it says so at the right of its name', async () => {
    held = [session({ end_at: iso('13 13:30'), moved_from_start_at: iso('14 9:00'), moved_by_role: 'coach' })];
    const p = await mount();
    await p.press('calendar-tab-day');
    expect(p.lay().filter((q) => q.part.type === 'Text').map((q) => drawn(q.part))).toEqual(expect.arrayContaining(['Jordan', 'Moved by you from Thu']));
  });

  it('2: moved within today: Week and Day show it in the row, and say it', async () => {
    const p = await mount();
    await p.move();
    await p.press(`time-${iso('13 16:00')}`);
    await p.send();
    expect(p.row()).toBe('Up next, Strength session with Jordan, 4:00 PM, Moved by you from Wed, 60 min, no call link yet');
    const lines = () => p.lay().filter((q) => q.part.type === 'Text').map((q) => drawn(q.part));
    expect(lines()).toContain('Moved by you from Wed');
    await p.press('calendar-tab-day');
    expect([p.row(), lines().find((words) => words.startsWith('4:00 PM \u00B7'))]).toEqual([expect.stringContaining('4:00 PM, Moved by you from Wed, 60 min'), expect.stringContaining('moved by you from Wed')]);
  });
});
