/**
 * Review of #1179, round 1 (LS lens): a client cancels or moves a session while its row stands open on the coach's week.
 * The page may keep the row for a half typed link. It may not go on saying that the session takes place.
 */
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../api/schedulingApi';

jest.mock('../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(async () => []), cancelSession: jest.fn() },
}));

import { schedulingApi } from '../../../api/schedulingApi';
import CoachBookingInboxScreen from '../CoachBookingInboxScreen';

const getCoachCalendar = schedulingApi.getCoachCalendar as jest.Mock;
const at = (day: number, hour: number, minute = 0) => new Date(2026, 9, day, hour, minute);
const one = (id: string, name: string, kind: string, start: Date, minutes: number) => ({
  id, client_id: `client-${id}`, coach_id: 'coach-1', status: 'scheduled', title: kind, session_type: { name: kind }, client_name: name,
  start_at: start.toISOString(), end_at: new Date(+start + minutes * 60_000).toISOString(), video_url: 'https://meet.example.com/a', meeting_link_status: 'ready',
}) as CoachingSession;
const maya = one('maya', 'Maya Lind', 'Form review', at(14, 10), 30);
const omar = one('omar', 'Omar Said', 'Strength session', at(14, 13), 60);
const ruth = one('ruth', 'Ruth Hall', 'Welcome call', at(15, 11), 30);
const gus = one('gus', 'Gus Tate', 'Form review', at(19, 14), 30);

/** What the server holds: a cancelled session is not in its answer. */
let held: CoachingSession[] = [];
let client: QueryClient;
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
type Rendered = Awaited<ReturnType<typeof render>>;
const spoken = (r: Rendered, part: string) => within(r.getByTestId(part)).queryAllByLabelText(/./).map((n) => String(n.props.accessibilityLabel));
type Navigation = React.ComponentProps<typeof CoachBookingInboxScreen>['navigation'];
const opened = async (navigation?: Navigation, first = 'calendar-row-omar', bar: React.ReactNode = null) => {
  const r = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} />{bar}</QueryClientProvider>);
  await waitFor(() => expect(r.queryByTestId(first)).toBeTruthy());
  return r;
};

beforeEach(() => {
  jest.useFakeTimers({ now: at(14, 9, 41) }); // Wednesday
  client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  held = [maya, omar, ruth, gus];
  getCoachCalendar.mockImplementation(async (from: string, to: string) => ({
    from, to, sessions: held.filter((s) => s.start_at < to && s.end_at > from), stretches: [], full_days: [] }));
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); });

it('the client cancels the next session while its row stands open: it is no longer "Up next" and no longer counted', async () => {
  const r = await opened();
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  held = [omar, ruth, gus];
  await wait(61_000); // the page has read the week again
  const today = spoken(r, 'calendar-today');
  expect(today.filter((l) => /Maya/.test(l) && /Up next|in \d+ minute|call link ready/i.test(l))).toEqual([]);
  expect(today.some((l) => /^Up next.*Omar/.test(l))).toBe(true);
  expect(r.queryByText('2 sessions')).toBeNull();
});

it('and its row does not keep the mark of the next one: that stands at the one after it', async () => {
  const r = await opened();
  const marked = () => within(r.getByTestId('calendar-today')).getAllByText(/^(Maya|Omar)/, { includeHiddenElements: true })
    .filter((title) => StyleSheet.flatten(title.props.style).fontWeight === '600').map((title) => String(title.props.children).split(/\s/)[0]);
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  expect(marked()).toEqual(['Maya']);
  held = [omar, ruth, gus];
  await wait(61_000);
  expect(spoken(r, 'calendar-today')[0]).toMatch(/^Maya, /);
  expect(marked()).toEqual(['Omar']);
});

it('and once its time has come the page does not count minutes below zero', async () => {
  const r = await opened();
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  held = [omar, ruth, gus];
  await wait(26 * 60_000); // 10:07
  expect(spoken(r, 'calendar-today').filter((l) => /-\d+ minute/.test(l))).toEqual([]);
});

it('the client moves a session of tomorrow away while its row stands open: the row does not read as before', async () => {
  const r = await opened();
  const before = spoken(r, 'calendar-week-card').find((l) => /Ruth/.test(l));
  await fireEvent.press(r.getByTestId('calendar-row-ruth'));
  held = [maya, omar, gus];
  await wait(61_000);
  expect(before).toBeTruthy();
  expect(spoken(r, 'calendar-week-card')).not.toContain(before);
});

it('a row opened while its session was under way does not stand under way in the next week', async () => {
  const r = await opened();
  await wait(25 * 60_000); // 10:06
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  await act(async () => jest.setSystemTime(at(19, 8))); // Monday, the app was left open
  await wait(61_000);
  expect(spoken(r, 'calendar-today').filter((l) => /Maya/.test(l))).toEqual([]);
  expect(r.queryByText('2 sessions')).toBeNull();
});

const GONE = 'No longer at this time.';
const LINK = 'https://meet.exa';
const saysGone = (r: Rendered) => r.queryAllByText(GONE, { includeHiddenElements: true }).length > 0; // a screen reader hears it in the row's own label
const box = (r: Rendered, id: string) => r.queryByTestId(`coach-call-link-${id}`)?.props.value;

it.each([['maya', maya, 'calendar-today', 'Maya, Form review'], ['ruth', ruth, 'calendar-week-card', 'Ruth, Welcome call']])(
  '%s left the week while a link was being typed: the row says so in its second line, the typed link stays in its box, and a press lets the row go', async (id, s, part, title) => {
    const r = await opened();
    await fireEvent.press(r.getByTestId(`calendar-row-${id}`));
    await fireEvent.changeText(r.getByTestId(`coach-call-link-${id}`), LINK);
    held = held.filter((x) => x !== s);
    await wait(61_000);
    expect(spoken(r, part)).toContain(`${title}, ${GONE}`);
    expect(within(r.getByTestId(part)).getByText(GONE, { includeHiddenElements: true })).toBeTruthy();
    expect(box(r, id)).toBe(LINK);
    await fireEvent.press(r.getByTestId(`calendar-row-${id}`));
    expect(r.queryByTestId(`calendar-row-${id}`)).toBeNull();
  });

it('moved inside the week: the open row stands once, in its new place, with its box, and is not gone', async () => {
  const r = await opened();
  await fireEvent.press(r.getByTestId('calendar-row-maya'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), LINK);
  held = [omar, ruth, { ...maya, start_at: at(16, 10).toISOString(), end_at: at(16, 10, 30).toISOString() }, gus];
  await wait(61_000);
  expect(r.getAllByTestId('calendar-row-maya')).toHaveLength(1);
  expect(spoken(r, 'calendar-week-card')).toContain('Fri 16, 10:00 AM, Maya, Form review');
  expect([saysGone(r), box(r, 'maya')]).toEqual([false, LINK]);
});

describe('cancelled by the coach on this page', () => {
  const cancel = async (r: Rendered) => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _words, buttons) => buttons?.find((b) => b.text === 'Cancel session')?.onPress?.());
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    held = [omar, ruth, gus];
    await fireEvent.press(r.getByTestId('coach-cancel-session-maya'));
  };
  it('the row keeps the words it has today, whatever is read after it', async () => {
    (schedulingApi.cancelSession as jest.Mock).mockResolvedValue({ id: 'maya' });
    const r = await opened();
    await cancel(r);
    await wait(26 * 60_000);
    expect(spoken(r, 'calendar-today')[0]).toBe('Maya, Form review, Session cancelled in TGP.');
    expect([saysGone(r), !!r.queryByText('2 sessions')]).toEqual([false, false]);
  });
  it('a read that is quicker than the answer says nothing of its own', async () => {
    let answer: () => void = () => undefined;
    (schedulingApi.cancelSession as jest.Mock).mockImplementation(() => new Promise((ok) => { answer = () => ok({ id: 'maya' }); }));
    const r = await opened();
    await cancel(r);
    await wait(61_000);
    expect(saysGone(r)).toBe(false);
    await act(async () => answer());
    await waitFor(() => expect(spoken(r, 'calendar-today')[0]).toBe('Maya, Form review, Session cancelled in TGP.'));
  });
});

it.each([['has gone', () => { held = [omar, ruth, gus]; }, `Maya, Form review, ${GONE}`], ['was recorded as done elsewhere', () => { held = [{ ...maya, status: 'completed' }, omar, ruth, gus]; }, '10:00 AM, Maya, Form review, Done']])(
  'Cancel session in the open box of a session that %s: its refusal stands in the box, and not under the row once that is closed', async (_what, change, label) => {
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _words, buttons) => buttons?.find((b) => b.text === 'Cancel session')?.onPress?.());
    (schedulingApi.cancelSession as jest.Mock).mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));
    const why = /^The connection dropped before the app could cancel the session/;
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    change();
    await wait(61_000);
    await fireEvent.press(r.getByTestId('coach-cancel-session-maya'));
    await waitFor(() => expect(within(r.getByTestId('calendar-open')).queryAllByText(why)).toHaveLength(1));
    expect(r.getByTestId('calendar-row-maya').props.accessibilityLabel).toBe(label);
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    expect(r.queryAllByText(why)).toHaveLength(0);
  });

describe('the clock of the page, with a row left open', () => {
  const row = (r: Rendered) => r.queryByTestId('calendar-row-maya')?.props.accessibilityLabel ?? null;
  const markable = (r: Rendered) => !!r.queryByTestId('coach-complete-maya');
  const clock = async (day: number, hour: number, minute: number) => { await act(async () => jest.setSystemTime(at(day, hour, minute))); await wait(30_000); };
  const DAYS = [15, 17, 19]; // Thursday, Saturday, Monday
  it('a session that takes place: the minute before, its start, its end, and the days after it', async () => {
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    for (const [hour, minute, words] of [
      [9, 59, 'Up next, Form review with Maya, 10:00 AM, in 1 minute, call link ready'], [10, 0, '10:00 AM, Maya, Form review, Until 10:30, call link ready'],
      [10, 29, '10:00 AM, Maya, Form review, Until 10:30, call link ready'], [10, 30, '10:00 AM, Maya, Form review, Ended 10:30'],
    ] as const) {
      await clock(14, hour, minute);
      expect([hour, minute, row(r), markable(r)]).toEqual([hour, minute, words, words.endsWith('Ended 10:30')]);
    }
    for (const day of DAYS) { await clock(day, 0, 1); await wait(61_000); expect([day, row(r)]).toEqual([day, null]); }
  });
  it('one that has gone says the same all day, offers no outcome, and is gone with the day', async () => {
    const r = await opened();
    await fireEvent.press(r.getByTestId('calendar-row-maya'));
    held = held.filter((s) => s !== maya);
    await wait(61_000);
    for (const [hour, minute] of [[9, 59], [10, 0], [10, 29], [10, 30], [23, 58]]) {
      await clock(14, hour, minute);
      expect([hour, minute, row(r), markable(r)]).toEqual([hour, minute, `Maya, Form review, ${GONE}`, false]);
    }
    for (const day of DAYS) { await clock(day, 0, 1); await wait(61_000); expect([day, row(r)]).toEqual([day, null]); }
  });
});

it('a week that is only kept proves nothing: over Sunday midnight without a connection the open row is not called gone', async () => {
  let put: (left?: () => React.ReactNode) => void = () => undefined;
  const Bar = () => { const [left, setLeft] = React.useState<(() => React.ReactNode) | undefined>(); put = (next) => setLeft(() => next); return <>{left?.()}</>; };
  const navigation: Navigation = { addListener: () => () => undefined, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }), setOptions: (o) => put(o.headerLeft) };
  jest.setSystemTime(at(18, 23, 40)); // Sunday
  const r = await opened(navigation, 'calendar-ring', <Bar />);
  const go = async (label: string) => { await fireEvent.press(r.getByLabelText(label)); await wait(100); };
  await go('Next week'); // read before the session was booked, and kept on the phone
  await go('This week');
  const late = one('late', 'Kim West', 'Check-in call', at(18, 23, 50), 40);
  held = [...held, late];
  await wait(61_000);
  await fireEvent.press(r.getByTestId('calendar-row-late'));
  expect(box(r, 'late')).toBe(late.video_url);
  getCoachCalendar.mockRejectedValue(Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' }));
  await act(async () => jest.setSystemTime(at(19, 0, 5)));
  await wait(61_000);
  expect(r.getByTestId('calendar-today')).toBeTruthy();
  expect(saysGone(r)).toBe(false);
  expect(spoken(r, 'calendar-today')[0]).toBe('11:50 PM, Kim, Check-in call, Until 12:30, call link ready');
  // The connection is back, and the read of the new week has it no more: now it is known.
  getCoachCalendar.mockImplementation(async (from: string, to: string) => ({ from, to, sessions: held.filter((s) => s !== late && s.start_at < to && s.end_at > from), stretches: [], full_days: [] }));
  await wait(61_000);
  expect(spoken(r, 'calendar-today').filter((l) => /Kim/.test(l))).toEqual([]);
});
