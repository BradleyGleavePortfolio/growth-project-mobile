jest.mock('../WeekPage', () => jest.requireActual('../zzm6WeekPage'));
/**
 * COACH-DAY-M: the tab Day of the coach's Calendar on the real page: how a coach gets to a day and away from it, what a
 * tap on a block does, and what stands there while there is no day to show. The numbers are the points of its order.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), listMySessions: jest.fn(), attachManualVideoLink: jest.fn(), cancelSession: jest.fn(), completeSession: jest.fn(), markNoShow: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { NOW, jan, one, weekOf } from '../../../../testSupport/coachDay';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
type Week = ReturnType<typeof weekOf>;
let server: (monday: Date) => Week | Error | Promise<never>;
let clients: QueryClient[] = [];
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const never = () => new Promise<never>(() => undefined);
const without = (id: string) => (monday: Date): Week => { const w = weekOf(monday); return { ...w, sessions: w.sessions.filter((s) => s.id !== id) }; };

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  server = weekOf;
  api.getCoachCalendar.mockImplementation(async (from, to) => {
    const week = await server(new Date(from));
    if (week instanceof Error) throw week;
    return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, ...week };
  });
  api.listMySessions.mockImplementation(async (_n, o) => (o?.status?.includes('requested') ? weekOf(jan('11')).sessions.filter((s) => s.status === 'requested') : []));
});
afterEach(async () => { await cleanup(); for (const c of clients) c.clear(); clients = []; jest.restoreAllMocks(); jest.useRealTimers(); });

/** The page with its bar; `day` opens the tab Day on it from the week. */
async function mount(day?: string, client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity }, mutations: { retry: false } } })) {
  clients.push(client);
  let put: (left?: () => React.ReactNode) => void = () => undefined;
  const heard: Record<string, () => void> = {};
  const navigation = {
    addListener: (event: 'focus' | 'blur', on: () => void) => { heard[event] = on; return () => undefined; },
    setOptions: (o: { headerLeft?: () => React.ReactNode }) => put(o.headerLeft), getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }),
  };
  const Bar = () => { const [left, set] = React.useState<(() => React.ReactNode) | undefined>(); put = (next) => set(() => next); return <View testID="bar">{left?.()}</View>; };
  const r = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /><Bar /></QueryClientProvider>);
  const bar = () => within(r.getByTestId('bar'));
  const tapDay = (label: string) => fireEvent.press(r.getByRole('button', { name: new RegExp(`^${label}(:|$)`) }));
  if (day) { await waitFor(() => expect(r.queryByLabelText('Loading your week')).toBeNull()); await tapDay(day); }
  return {
    ...r, tapDay, client, say: (event: string) => act(async () => heard[event]()),
    bar: () => bar().queryAllByRole('button').map((b) => b.props.accessibilityLabel), arrow: (label: string) => fireEvent.press(bar().getByLabelText(label)),
    title: () => r.getAllByRole('header')[0].props.children, facts: () => plain(r.getByTestId('calendar-top')).slice(1).join(' '),
    grid: () => within(r.getByTestId('calendar-grid')).queryAllByLabelText(/./).map((n) => n.props.accessibilityLabel),
    row: (id: string) => r.getByTestId(`calendar-row-${id}`), has: (testID: string) => r.queryAllByTestId(testID).length > 0,
  };
}
const plain = (box: Parameters<typeof within>[0]) => within(box).queryAllByText(/./, { includeHiddenElements: true }).map((t) => [t.props.children].flat(9).join('').replace(/\u00A0/g, ' ').replace(/\n/g, ' \u00B7 '));
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const answered = () => { const ask = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); return () => act(async () => ask.mock.calls[0][2]?.[1].onPress?.()); };

describe('the way to a day', () => {
  it('1, 3: Day, Week, Requests; it opens on Week; the seven days are buttons there and on Day, and only Day says which one is chosen', async () => {
    const r = await mount();
    await waitFor(() => expect(r.getAllByRole('tab').map((t) => [t.props.accessibilityLabel, t.props.accessibilityState.selected])).toEqual([['Day', false], ['Week', true], ['Requests 1', false]]));
    const days = () => r.getAllByRole('button').filter((b) => String(b.props.testID).startsWith('calendar-day-'));
    await waitFor(() => expect(days().map((d) => d.props.accessibilityLabel)).toEqual([
      'Mon 11: 1 session', 'Tue 12: 1 session', 'Wed 13: 3 sessions, 1 request', 'Thu 14: 6 sessions', 'Fri 15: 1 session', 'Sat 16: no sessions', 'Sun 17: no sessions']));
    expect(days().map((d) => d.props.accessibilityState?.selected)).toEqual(Array(7).fill(undefined));
    await r.tapDay('Thu 14');
    expect([r.title(), r.facts()]).toEqual(['Thursday, Jan 14', 'Full \u00B7 6 sessions']);
    expect(r.getByRole('tab', { name: 'Day' }).props.accessibilityState.selected).toBe(true);
    expect(days().map((d) => d.props.accessibilityState.selected)).toEqual([false, false, false, true, false, false, false]);
    await r.tapDay('Fri 15');
    expect([r.title(), r.facts()]).toEqual(['Friday, Jan 15', '1 session \u00B7 7 h open']);
    expect(api.getCoachCalendar).toHaveBeenCalledTimes(1); // the week in hand holds its days
  });

  it('2, 9: the tab opens on today, as drawn; a screen reader goes through it in order and hears now once', async () => {
    const r = await mount('Wed 13');
    expect([r.title(), r.facts()]).toEqual(['Wednesday, Jan 13', '3 sessions \u00B7 1 request \u00B7 2 h 45 min open']);
    expect(r.grid()).toEqual([
      '9:00 AM, Ana, Check-in call, Ended 9:30', 'Mark Check-in call done', 'Now, 9:41 AM', 'Up next, Form review with Maya, 10:00 AM, in 19 minutes, call link ready',
      'Open, 11:00 AM to 12:00 PM', '1:00 PM, Jordan, Strength session, 60 min, no call link yet', 'Open, 2:15 PM to 3:15 PM', '3:30 PM, Nina asks for a check-in call, Answer by 2:30 PM', 'Open, 4:15 PM to 5:00 PM']);
    expect([r.has('calendar-ring'), r.has('calendar-waiting'), r.queryAllByText('Past sessions').length]).toEqual([false, false, 0]);
    for (const b of r.getAllByRole('button')) expect(within(b).queryAllByRole('button')).toHaveLength(0);
    await wait(20 * 60_000);
    expect(r.grid().slice(1, 4)).toEqual(['Mark Check-in call done', '10:00 AM, Maya, Form review, Until 10:45, call link ready', 'Now, 10:01 AM']);
    // 8: the one under way is in forest, and the next one is not.
    const [maya, jordan, nina] = ['maya', 'jordan', 'nina'].map((id) => StyleSheet.flatten(r.getByTestId(`calendar-card-${id}`, { includeHiddenElements: true }).props.style).backgroundColor);
    expect([maya === jordan, jordan === nina]).toEqual([false, true]);
  });

  it('5: the arrows go a day at a time over the end of a week, one read for each new week, and Today goes back', async () => {
    const r = await mount('Sat 16');
    expect(r.bar()).toEqual(['Previous day', 'Next day', 'Today']);
    for (let i = 0; i < 10; i += 1) await r.arrow('Next day');
    await wait(100);
    expect(r.title()).toBe('Tuesday, Jan 26');
    expect(api.getCoachCalendar.mock.calls.map(([from]) => new Date(from).getDate())).toEqual([11, 18, 25]);
    await r.arrow('Today');
    expect([r.title(), r.bar()]).toEqual(['Wednesday, Jan 13', ['Previous day', 'Next day']]);
    for (let i = 0; i < 3; i += 1) await r.arrow('Previous day');
    expect(r.title()).toBe('Sunday, Jan 10');
  });

  it('5: the day chosen last while its week stands, else today, else that Monday; on Week the arrows are the week\u2019s', async () => {
    const r = await mount('Fri 15');
    await fireEvent.press(r.getByTestId('calendar-tab-week'));
    expect(r.bar()).toEqual(['Previous week', 'Next week']);
    await r.arrow('Next week');
    await fireEvent.press(r.getByTestId('calendar-tab-day'));
    expect(r.title()).toBe('Monday, Jan 18');
    await fireEvent.press(r.getByTestId('calendar-tab-week'));
    await r.arrow('This week');
    await fireEvent.press(r.getByTestId('calendar-tab-day'));
    expect(r.title()).toBe('Friday, Jan 15');
    await fireEvent.press(r.getByTestId('calendar-tab-requests'));
    expect(r.bar()).toEqual([]);
  });

  it('5: at the edge of the 52 weeks an arrow does nothing', async () => {
    const r = await mount();
    for (let i = 0; i < 53; i += 1) await r.arrow('Next week');
    await fireEvent.press(r.getByTestId('calendar-tab-day'));
    for (let i = 0; i < 8; i += 1) await r.arrow('Next day');
    expect(r.title()).toBe('Sunday, Jan 16');
  });

  it('5, 6: over midnight today is the new day, and the session under way goes with it', async () => {
    server = (monday) => ({ ...weekOf(monday), sessions: [one('Ana Reyes', 'Late call', '13 23:30', '14 0:30')] });
    const r = await mount('Wed 13');
    await act(async () => jest.setSystemTime(jan('14 0:10')));
    await wait(30_000);
    expect([r.title(), r.grid().slice(0, 2)]).toEqual(['Thursday, Jan 14', ['11:30 PM, Ana, Late call, Until 12:30, no call link yet', 'Now, 12:10 AM']]);
  });
});

it('4: the days and the tabs are pinned on Day alone, and not while a keyboard is up: the box in use stays the same box', async () => {
  const r = await mount();
  const pinned = () => r.getByTestId('coach-calendar').props.stickyHeaderIndices;
  await waitFor(() => expect(r.getByTestId('calendar-row-jordan')).toBeTruthy());
  expect([pinned(), r.has('calendar-pinned')]).toEqual([undefined, false]);
  await r.tapDay('Wed 13');
  expect(pinned()).toEqual([2]);
  for (const what of ['Wed 13: 3 sessions, 1 request', 'Day', 'Requests 1']) expect(within(r.getByTestId('calendar-pinned')).getByLabelText(what)).toBeTruthy();
  await fireEvent.press(r.row('jordan'));
  await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.exa');
  for (const [event, at] of [['keyboardDidShow', undefined], ['keyboardDidHide', [2]]] as const) {
    await act(async () => { DeviceEventEmitter.emit(event, { endCoordinates: { screenY: 400, height: 267, width: 375, screenX: 0 } }); });
    expect([event, pinned(), r.getByTestId('coach-call-link-jordan').props.value]).toEqual([event, at, 'https://meet.exa']);
  }
});

describe('11: a tap on a block', () => {
  const card = (r: Awaited<ReturnType<typeof mount>>) => r.queryAllByTestId('calendar-open').length;
  it('opens the week\u2019s own card, one at a time, and closes it; it stays over a tick and a new answer with its half typed link, and goes with the day', async () => {
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('maya'));
    await fireEvent.press(r.row('jordan'));
    expect([card(r), r.row('maya').props.accessibilityState.expanded, r.row('jordan').props.accessibilityState.expanded]).toEqual([1, false, true]);
    await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.exa');
    server = without('jordan');
    await wait(61_000);
    expect(r.getByTestId('coach-call-link-jordan').props.value).toBe('https://meet.exa');
    await fireEvent.press(r.row('jordan'));
    expect([card(r), r.has('calendar-row-jordan')]).toEqual([0, false]);
    await fireEvent.press(r.row('maya'));
    await r.arrow('Next day');
    await r.arrow('Previous day');
    expect(card(r)).toBe(0);
  });

  it('cancelled: the answer stands under the block, read aloud once; the block stays, quiet and no button, until another one is tapped', async () => {
    const aloud = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
    api.cancelSession.mockResolvedValue({ id: 'maya' } as CoachingSession);
    const go = answered();
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('maya'));
    await fireEvent.press(r.getByTestId('coach-cancel-session-maya'));
    server = without('maya');
    await go();
    await waitFor(() => expect(r.facts()).toBe('2 sessions \u00B7 1 request \u00B7 2 h 45 min open'));
    expect(plain(r.getByTestId('calendar-day-answer'))).toEqual(['Session cancelled in TGP.']);
    expect(aloud.mock.calls).toEqual([['Session cancelled in TGP.']]);
    expect([r.row('maya').props.accessibilityLabel, r.row('maya').props.accessibilityRole]).toEqual(['10:00 AM, Maya, Form review, Session cancelled in TGP.', undefined]);
    expect(r.queryAllByText('Session cancelled in TGP.').length).toBe(0); // a screen reader hears it with the block, not a second time in the card
    expect(r.grid()).toContain('Up next, Strength session with Jordan, 1:00 PM, 60 min, no call link yet');
    await wait(100);
    expect(r.has('calendar-row-maya')).toBe(true); // the week has been read again without it
    await fireEvent.press(r.row('jordan'));
    expect([r.has('calendar-row-maya'), card(r)]).toEqual([false, 1]);
  });

  it('Mark done acts at once: the block says Done and no card stands; a refusal stands under the block until something is tapped, and in the block\u2019s own card after that', async () => {
    api.completeSession.mockRejectedValueOnce(offline).mockResolvedValueOnce({ id: 'ana' } as CoachingSession);
    const r = await mount('Wed 13');
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await waitFor(() => expect(plain(r.getByTestId('calendar-day-answer'))[0]).toMatch(/^The connection dropped/));
    await fireEvent.press(r.row('jordan'));
    expect(plain(r.getByTestId('calendar-day-answer')).join()).not.toMatch(/connection dropped/);
    await fireEvent.press(r.row('jordan'));
    expect(r.has('calendar-day-answer')).toBe(false); // it does not lie over the next hours for good
    await fireEvent.press(r.row('ana'));
    expect(plain(r.getByTestId('calendar-day-answer'))).toEqual([expect.stringMatching(/^The connection dropped/), 'Mark missed', 'Mark done']);
    await fireEvent.press(r.row('ana'));
    expect(r.has('calendar-day-answer')).toBe(false);
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await waitFor(() => expect(r.grid()[0]).toBe('9:00 AM, Ana, Check-in call, Done'));
    expect([r.has('calendar-day-answer'), plain(r.getByTestId('calendar-grid')).includes('Done')]).toEqual([false, true]);
  });

  // The answers kept by session (fix round 1 of #1179), as they stand on a day.
  it('gone: a session that left the calendar while its card stands open says so, is not next and not counted; its typed link stays, and a press lets it go', async () => {
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('maya'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-maya'), 'https://meet.exa');
    server = () => offline; // a read that fails proves nothing
    await wait(61_000);
    expect([r.row('maya').props.accessibilityLabel, r.facts()]).toEqual([expect.stringMatching(/^Up next, Form review with Maya/), '3 sessions \u00B7 1 request \u00B7 2 h 45 min open']);
    server = without('maya');
    await wait(61_000);
    expect([r.row('maya').props.accessibilityLabel, r.facts()]).toEqual(['10:00 AM, Maya, Form review, No longer at this time.', '2 sessions \u00B7 1 request \u00B7 2 h 45 min open']);
    expect([plain(r.getByTestId('calendar-day-answer'))[0], card(r), r.getByTestId('coach-call-link-maya').props.value]).toEqual(['No longer at this time.', 1, 'https://meet.exa']);
    expect(r.grid()).toContain('Up next, Strength session with Jordan, 1:00 PM, 60 min, no call link yet');
    await fireEvent.press(r.row('maya'));
    expect([r.has('calendar-row-maya'), r.has('calendar-day-answer')]).toEqual([false, false]);
  });

  // Every session as it is but Jordan's, which another device moved to `start`.
  const jordanAt = (start: string, end: string) => (monday: Date): Week => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'jordan' ? { ...s, start_at: jan(start).toISOString(), end_at: jan(end).toISOString() } : s)) });
  it('moved to another day of the week while its card stands open: the block says so as one that has gone, with the half typed link; a press lets it go, and it stands on its new day', async () => {
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.exa');
    server = jordanAt('15 13:00', '15 14:00');
    await wait(61_000);
    expect([r.row('jordan').props.accessibilityLabel, r.facts()]).toEqual(['1:00 PM, Jordan, Strength session, No longer at this time.', '2 sessions \u00B7 1 request \u00B7 2 h 45 min open']);
    expect([plain(r.getByTestId('calendar-day-answer'))[0], card(r), r.getByTestId('coach-call-link-jordan').props.value]).toEqual(['No longer at this time.', 1, 'https://meet.exa']);
    expect(r.getByRole('button', { name: /^Fri 15/ }).props.accessibilityLabel).toBe('Fri 15: 2 sessions'); // the days count it where it is now
    await fireEvent.press(r.row('jordan'));
    expect([r.has('calendar-row-jordan'), r.has('calendar-day-answer')]).toEqual([false, false]);
    await r.tapDay('Fri 15');
    expect([r.row('jordan').props.accessibilityLabel, r.facts()]).toEqual(['1:00 PM, Jordan, Strength session, 60 min, no call link yet', expect.stringMatching(/^2 sessions/)]);
    await fireEvent.press(r.row('jordan'));
    expect(r.getByTestId('coach-call-link-jordan').props.value).toBe('https://meet.exa');
  });

  it('moved within its day while its card stands open: the block goes to its new hour with its card, and is not gone', async () => {
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.exa');
    server = jordanAt('13 14:15', '13 15:15');
    await wait(61_000);
    expect([r.row('jordan').props.accessibilityLabel, card(r), r.getByTestId('coach-call-link-jordan').props.value]).toEqual(['2:15 PM, Jordan, Strength session, 60 min, no call link yet', 1, 'https://meet.exa']);
    expect(r.queryAllByText('No longer at this time.', { includeHiddenElements: true })).toHaveLength(0);
  });

  it('a session that runs over midnight stands on the new day with its open card, and is not gone', async () => {
    server = (monday) => ({ ...weekOf(monday), sessions: [one('Ana Reyes', 'Late call', '13 23:30', '14 0:30')] });
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('ana'));
    await act(async () => jest.setSystemTime(jan('14 0:10')));
    await wait(61_000);
    expect([r.title(), r.row('ana').props.accessibilityLabel, card(r)]).toEqual(['Thursday, Jan 14', '11:30 PM, Ana, Late call, Until 12:30, no call link yet', 1]);
  });

  it('moved to another day while the answer to its link is on its way: it says nothing before that has come', async () => {
    let end: () => void = () => undefined;
    api.attachManualVideoLink.mockImplementation((id) => new Promise((ok) => { end = () => ok({ id } as CoachingSession); }));
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.example.com/jordan');
    await fireEvent.press(r.getByTestId('coach-save-link-jordan'));
    server = jordanAt('15 13:00', '15 14:00');
    await wait(61_000);
    expect(r.row('jordan').props.accessibilityLabel).toMatch(/^1:00 PM, Jordan, Strength session, 60 min/);
    await act(async () => end());
    await wait(61_000);
    expect(r.row('jordan').props.accessibilityLabel).toBe('1:00 PM, Jordan, Strength session, No longer at this time.');
  });

  it('two refusals: the last one stands, then the one before; one that comes while another card is open waits for it to close, also over a day turned', async () => {
    server = (monday) => ({ ...weekOf(monday), sessions: weekOf(monday).sessions.map((s) => (s.id === 'maya' ? { ...s, start_at: jan('13 8:00').toISOString(), end_at: jan('13 8:45').toISOString() } : s)) });
    const fail: Record<string, () => void> = {};
    api.completeSession.mockImplementation((id) => new Promise((_ok, no) => { fail[id] = () => no(offline); }));
    const r = await mount('Wed 13');
    const says = () => (r.has('calendar-day-answer') ? [r.has('calendar-open'), StyleSheet.flatten(r.getByTestId('calendar-day-answer').props.style).marginTop as number] : null);
    for (const id of ['maya', 'ana']) { await fireEvent.press(r.getByTestId(`coach-complete-${id}`)); await wait(10); await act(async () => fail[id]()); await wait(10); }
    const ana = says()!;
    await fireEvent.press(r.row('jordan'));
    await fireEvent.press(r.row('jordan'));
    const maya = says()!;
    expect([ana[0], maya[0], maya[1] < ana[1]]).toEqual([false, false, true]);
    await fireEvent.press(r.getByTestId('coach-complete-ana'));
    await fireEvent.press(r.row('jordan')); // Maya's goes, Jordan's card opens
    await act(async () => fail.ana());
    await wait(10);
    expect(says()![0]).toBe(true);
    await fireEvent.press(r.row('jordan'));
    expect(says()).toEqual(ana);
    await r.arrow('Next day');
    await r.arrow('Previous day');
    expect(says()).toEqual(ana);
  });

  it('a refused Save call link stands where every refusal stands: under its block once no other card is open, until the next tap, and in its own card; one that is taken leaves nothing', async () => {
    const end: { no?: () => void; ok?: () => void } = {};
    api.attachManualVideoLink.mockImplementation((id) => new Promise((ok, no) => { end.no = () => no(offline); end.ok = () => ok({ id } as CoachingSession); }));
    const r = await mount('Wed 13');
    const says = () => (r.has('calendar-day-answer') ? plain(r.getByTestId('calendar-day-answer')).filter((t) => /^The connection|^Call link saved/.test(t)) : null);
    const why = 'The connection dropped before the app could save the call link. Reconnect and refresh your schedule before trying again.';
    await fireEvent.press(r.row('jordan'));
    await fireEvent.changeText(r.getByTestId('coach-call-link-jordan'), 'https://meet.example.com/jordan');
    await fireEvent.press(r.getByTestId('coach-save-link-jordan'));
    await fireEvent.press(r.row('maya'));
    await act(async () => end.no?.());
    await wait(10);
    expect([card(r), says()]).toEqual([1, []]); // Maya's card stays as it is
    await fireEvent.press(r.row('maya'));
    expect([card(r), says()]).toEqual([0, [why]]);
    await fireEvent.press(r.row('jordan'));
    expect([card(r), says(), r.getByTestId('coach-call-link-jordan').props.value]).toEqual([1, [why], 'https://meet.example.com/jordan']);
    await fireEvent.press(r.row('jordan'));
    expect(says()).toBeNull();
    await fireEvent.press(r.row('jordan'));
    await fireEvent.press(r.getByTestId('coach-save-link-jordan'));
    await act(async () => end.ok?.());
    await waitFor(() => expect(says()).toEqual(['Call link saved. Your client can open it from their session.']));
    await fireEvent.press(r.row('jordan'));
    expect(says()).toBeNull();
  });

  it('Mark missed stands in the card of an ended one, and a refusal over its buttons; a request leads to the tab Requests', async () => {
    api.markNoShow.mockRejectedValue(offline);
    const go = answered();
    const r = await mount('Wed 13');
    await fireEvent.press(r.row('ana'));
    expect(r.getAllByTestId('coach-complete-ana')).toHaveLength(1);
    await fireEvent.press(r.getByTestId('coach-no-show-ana'));
    await go();
    await waitFor(() => expect(plain(r.getByTestId('calendar-day-answer'))).toEqual([expect.stringMatching(/^The connection dropped/), 'Mark missed', 'Mark done']));
    await fireEvent.press(r.row('nina'));
    expect(r.title()).toBe('Requests');
  });
});

describe('12, 13: a day without a grid', () => {
  const page = (r: Awaited<ReturnType<typeof mount>>) => plain(r.getByTestId('coach-calendar')).join(' / ');
  it('a day off, no hours, a day that is over: a card or a sentence; time off with a session and a full day say it over the hours', async () => {
    const r = await mount('Sun 17');
    expect(page(r)).toMatch(/No hours on Sunday \/ Clients cannot book this day\.$/);
    expect([r.facts(), r.has('calendar-grid')]).toEqual(['No sessions', false]);
    await r.tapDay('Thu 14');
    expect(page(r)).toMatch(/Requests 1 \/ Clients cannot book this day\. \/ 8 AM/);
    await r.arrow('Next day');
    for (let i = 0; i < 7; i += 1) await r.arrow('Next day');
    await waitFor(() => expect(r.facts()).toBe('Day off'));
    expect(page(r)).toMatch(/Time off \u00B7 Family \/ All day\. Clients cannot book this day\.$/);
    await r.arrow('Next day');
    expect(r.facts()).toBe('Day off \u00B7 1 session');
    expect(page(r)).toMatch(/Time off \u00B7 Family \u00B7 all day \/ 10 AM/);
    server = () => ({ sessions: [], stretches: [], full_days: [] });
    await r.arrow('Today');
    await wait(61_000);
    await r.arrow('Previous day');
    expect(page(r)).toMatch(/No sessions on Tuesday\.$/);
  });

  it('loading says no fact; a failure keeps the week\u2019s own words and Try again; the day, the seven days and the tabs stand', async () => {
    server = never;
    const r = await mount();
    await fireEvent.press(r.getByTestId('calendar-tab-day'));
    expect([r.title(), r.facts().trim()]).toEqual(['Wednesday, Jan 13', '']);
    expect([r.getAllByLabelText('Loading your week').length, r.getAllByRole('tab').length, r.getAllByRole('button', { name: /^\w{3} \d+$/ }).length]).toEqual([1, 3, 7]);
    expect(page(r)).not.toMatch(/No |open|Open/);
    server = () => offline;
    await r.client.cancelQueries();
    await act(async () => { void r.client.refetchQueries(); });
    await waitFor(() => expect(r.getByText('Your week didn\u2019t load.')).toBeTruthy());
    expect(r.facts().trim()).toBe('');
    server = weekOf;
    await fireEvent.press(r.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(r.facts()).toBe('3 sessions \u00B7 1 request \u00B7 2 h 45 min open'));
  });

  it('offline the saved week stands with its time; back in view it reads again', async () => {
    const r = await mount('Wed 13');
    server = () => offline;
    await r.say('blur');
    await r.say('focus');
    await waitFor(() => expect(page(r)).toMatch(/You\u2019re offline\. This is your week as of 9:41 AM\./));
    expect(r.grid()).toContain('Open, 11:00 AM to 12:00 PM');
  });
});
