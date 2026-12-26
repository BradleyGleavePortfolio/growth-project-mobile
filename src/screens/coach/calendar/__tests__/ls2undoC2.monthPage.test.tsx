/**
 * COACH-MONTH-M: the tab Month of the coach's Calendar on the real page: what is read and when, what a day of the grid
 * shows and says, the chosen day under it, and what stands there while there is no month. The numbers are the points of its order.
 */
import React from 'react';
import { Alert, Dimensions, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachMonth, CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../hooks/useCoachMonth', () => jest.requireActual('../../../../hooks/useCoachMonthLs2C2'));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), getCoachMonth: jest.fn(), listMySessions: jest.fn(), cancelSession: jest.fn(), completeSession: jest.fn(), getOpenSlots: jest.fn(), rescheduleSession: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { LINK, NOW, jan, one, weekOf } from '../../../../testSupport/coachDay';
import { answer, monthOf, row } from '../../../../testSupport/coachMonth';
import { brand, colors, gold, lightTokens } from '../../../../theme/tokens';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
type Month = Partial<CoachMonth>;
let server: (from: Date, to: Date) => Month | Error | Promise<Month>;
let clients: QueryClient[] = [];
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const refused = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });
const only = (...sessions: CoachMonth['sessions']) => () => ({ sessions, days_off: [] });

beforeEach(() => {
  const size = { width: 390, height: 844, scale: 3, fontScale: 1 }; // jest's own phone has text at 200 percent, where the list stands: monthOnPhone.test.tsx
  Dimensions.set({ window: size, screen: size });
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  server = monthOf;
  api.getCoachMonth.mockImplementation(async (from, to) => {
    const month = await server(new Date(from), new Date(to));
    if (month instanceof Error) throw month;
    return answer({ from, to, ...month });
  });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, ...weekOf(new Date(from)) }));
  api.listMySessions.mockImplementation(async (_n, o) => (o?.status?.includes('requested') ? weekOf(jan('11')).sessions.filter((s) => s.status === 'requested') : []));
});
afterEach(async () => { await cleanup(); for (const c of clients) c.clear(); clients = []; jest.restoreAllMocks(); jest.useRealTimers(); });

const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const words = (box: Parameters<typeof within>[0]) => within(box).queryAllByText(/./, { includeHiddenElements: true }).map((t) => [t.props.children].flat(9).join('').replace(/\u00A0/g, ' ').replace(/\n/g, ' \u00B7 '));
const ROWS = /^calendar-month-row-(?!.*-whole$)/; // the row itself, not the box around it and what it opened
/** The months read so far, each by the first day of its grid. */
const reads = () => api.getCoachMonth.mock.calls.map(([from]) => new Date(from).toDateString().slice(4, 10));

/** The page with its bar, on the tab Month unless `tab` says another. */
async function mount(tab = 'month', client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity }, mutations: { retry: false } } })) {
  clients.push(client);
  let put: (left?: () => React.ReactNode) => void = () => undefined;
  let last: (() => React.ReactNode) | undefined;
  const heard: Record<string, () => void> = {};
  const navigation = {
    addListener: (event: 'focus' | 'blur', on: () => void) => { heard[event] = on; return () => undefined; },
    setOptions: (o: { headerLeft?: () => React.ReactNode }) => { last = o.headerLeft; put(last); }, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }),
  };
  const Bar = () => { const [left, set] = React.useState<(() => React.ReactNode) | undefined>(); put = (next) => set(() => next); return <View testID="bar">{left?.()}</View>; };
  const r = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /><Bar /></QueryClientProvider>);
  const bar = () => within(r.getByTestId('bar'));
  const page = {
    ...r, client, say: (event: string) => act(async () => heard[event]()),
    open: async (name: string) => { await fireEvent.press(r.getByTestId(`calendar-tab-${name}`)); await wait(1); },
    tabs: () => r.getAllByRole('tab').map((t) => `${t.props.accessibilityLabel}${t.props.accessibilityState.selected ? ' *' : ''}`),
    bar: () => bar().queryAllByRole('button').map((b) => `${b.props.accessibilityLabel}${b.props.accessibilityState?.disabled ? ', disabled' : ''}`),
    /** The later arrow twice before the page has drawn itself anew. */
    twice: async () => {
      const { onPress } = (last!() as React.ReactElement<{ children: React.ReactElement<{ onPress: () => void }>[] }>).props.children[1].props;
      await act(async () => { onPress(); onPress(); });
      await wait(1);
    },
    arrow: async (label: string) => { await fireEvent.press(bar().getByLabelText(label)); await wait(1); },
    top: () => words(r.getByTestId('calendar-top')).map((t) => t.trim()),
    /** A day of the grid by month and day: "1-14". */
    day: (at: string) => r.getByTestId(`calendar-date-${at}`),
    tap: async (at: string) => { await fireEvent.press(r.getByTestId(`calendar-date-${at}`)); await wait(1); },
    chosen: () => r.getAllByRole('button').filter((b) => String(b.props.testID).startsWith('calendar-date-') && b.props.accessibilityState.selected).map((b) => String(b.props.testID).slice(14)),
    below: () => words(r.getByTestId('calendar-month-day')), has: (testID: string) => r.queryAllByTestId(testID).length > 0,
  };
  if (tab !== 'week') { await waitFor(() => expect(r.getByRole('tab', { name: 'Requests 1' })).toBeTruthy()); await page.open(tab); }
  return page;
}
const looks = (box: Parameters<typeof within>[0], text: string) => StyleSheet.flatten(within(box).getByText(text, { includeHiddenElements: true }).props.style);
const ground = (box: Parameters<typeof within>[0], testID: string) => StyleSheet.flatten(within(box).getByTestId(testID, { includeHiddenElements: true }).props.style).backgroundColor;

describe('the tab and its reads', () => {
  it('1: Day, Week, Month, Requests; it opens on the month of today, and a chosen day stays while the coach is on other tabs', async () => {
    const r = await mount('week');
    await waitFor(() => expect(r.tabs()).toEqual(['Day', 'Week *', 'Month', 'Requests 1']));
    expect(api.getCoachMonth).not.toHaveBeenCalled();
    await r.open('month');
    expect([r.tabs()[2], r.top(), r.chosen()]).toEqual(['Month *', ['January', '79 sessions \u00B7 2 requests'], ['1-13']]);
    await r.tap('1-20');
    for (const other of ['requests', 'day', 'week']) { await r.open(other); expect(r.has('calendar-month')).toBe(false); }
    await r.open('month');
    expect(r.chosen()).toEqual(['1-20']);
  });

  it('1: a server without the month (404): no tab Month for as long as the page lives, and nothing else changes', async () => {
    server = () => refused(404);
    const r = await mount();
    await waitFor(() => expect(r.tabs()).toEqual(['Day', 'Week *', 'Requests 1']));
    expect([r.top()[0], r.bar(), r.has('calendar-today')]).toEqual(['Sam\u2019s week', ['Previous week', 'Next week'], true]);
    server = monthOf;
    await r.open('day');
    await r.say('blur');
    await r.say('focus');
    await wait(120_000);
    expect([r.tabs(), api.getCoachMonth.mock.calls.length]).toEqual([['Day *', 'Week', 'Requests 1'], 1]);
  });

  it('1: a 404 that comes when the coach has left the tab counts for nothing: the next press asks again, and then the tab goes', async () => {
    let fail: () => void = () => undefined;
    server = () => new Promise((_ok, no) => { fail = () => no(refused(404)); });
    const r = await mount();
    await r.open('week');
    await act(async () => fail());
    await wait(10);
    expect(r.tabs()).toEqual(['Day', 'Week *', 'Month', 'Requests 1']);
    server = () => refused(404);
    await r.open('month');
    await wait(10);
    expect([r.tabs(), api.getCoachMonth.mock.calls.length]).toEqual([['Day', 'Week *', 'Requests 1'], 2]);
  });

  it('1: where the page of the week is not there, there is no Month', async () => {
    api.getCoachCalendar.mockRejectedValue(refused(404));
    const r = await mount('week');
    await waitFor(() => expect(r.queryAllByRole('tab')).toHaveLength(0));
    expect(api.getCoachMonth).not.toHaveBeenCalled();
  });

  it('2: one read for the whole grid, the months beside it ahead: three for the tab, one more for each turn, none for the way back, none while another tab stands', async () => {
    const r = await mount();
    const [[from, to]] = api.getCoachMonth.mock.calls;
    expect([new Date(from), new Date(to)]).toEqual([new Date(2026, 11, 28), new Date(2027, 1, 1)]);
    expect(reads()).toEqual(['Dec 28', 'Nov 30', 'Feb 01']);
    await r.arrow('Next month');
    expect([r.top()[0], r.has('calendar-month-day')]).toEqual(['February', true]); // it was read before: nothing waits
    await r.arrow('Next month');
    await r.arrow('Previous month');
    expect(reads().slice(3)).toEqual(['Mar 01', 'Mar 29']);
    await r.open('week');
    await wait(300_000);
    expect(reads()).toHaveLength(5);
    await r.open('month');
    expect(reads().slice(5)[0]).toBe('Feb 01');
    await wait(60_000);
    expect(reads().filter((at) => at === 'Feb 01')).toHaveLength(3); // while it stands it is read each minute, as the week is
  });

  it('2: twelve months either way; the arrow at the end does nothing and says so, and so do the grey days beyond it', async () => {
    const r = await mount();
    for (let i = 0; i < 14; i += 1) await r.arrow('Next month');
    expect([r.top()[0], r.bar()]).toEqual(['January 2028', ['Previous month', 'Next month, disabled', 'Today']]);
    await r.tap('2-1');
    expect([r.top()[0], r.day('2-1').props.accessibilityState.disabled, r.day('12-31').props.accessibilityState.disabled]).toEqual(['January 2028', true, undefined]);
    for (let i = 0; i < 26; i += 1) await r.arrow('Previous month');
    expect([r.top()[0], r.bar()]).toEqual(['January 2026', ['Previous month, disabled', 'Next month', 'Today']]);
    for (const beyond of ['Dec 01', 'Jan 31']) expect(reads()).not.toContain(beyond); // December 2025, February 2028
    await r.arrow('Today');
    expect(r.top()[0]).toBe('January');
    for (let i = 0; i < 11; i += 1) await r.arrow('Next month');
    await r.twice();
    expect(r.top()[0]).toBe('January 2028');
  });
});

describe('the month', () => {
  it('3: the top names the month and counts its own days; no ring, no strip of days; Today stands for another month and for another day, and brings both back', async () => {
    const r = await mount();
    expect([r.bar(), r.has('calendar-ring'), r.has('calendar-day-1')]).toEqual([['Previous month', 'Next month'], false, false]);
    await r.tap('1-14');
    expect(r.bar()).toEqual(['Previous month', 'Next month', 'Today']);
    await r.arrow('Today');
    expect([r.chosen(), r.bar()]).toEqual([['1-13'], ['Previous month', 'Next month']]);
    await r.arrow('Next month');
    expect([r.top(), r.bar()]).toEqual([['February', '3 sessions'], ['Previous month', 'Next month', 'Today']]);
    await r.arrow('Next month');
    expect(r.top()).toEqual(['March', 'No sessions']);
    await r.arrow('Today');
    expect([r.top()[0], r.chosen()]).toEqual(['January', ['1-13']]);
    for (let i = 0; i < 2; i += 1) await r.arrow('Previous month');
    expect(r.top()[0]).toBe('November 2026');
    await r.open('week');
    expect(r.bar()).toEqual(['Previous week', 'Next week']);
  });

  it('4: a pill in three steps with dark ink, a dot where a request waits, Off on a day off without sessions, and nothing in a grey day or an empty one', async () => {
    server = (from, to) => { const m = monthOf(from, to); return { ...m, sessions: [...m.sessions, row('off', jan('24 9:00'))] }; };
    const r = await mount();
    for (const [at, many, color] of [['1-2', '1', lightTokens.surface.sage], ['1-8', '2', lightTokens.surface.sage], ['1-4', '3', brand[100]], ['1-7', '5', brand[100]], ['1-14', '6', brand[300]]] as const) {
      expect([at, words(r.day(at)), ground(r.day(at), 'calendar-pill'), looks(r.day(at), many).color]).toEqual([at, [at.slice(2), many], color, colors.ink]);
    }
    expect(['1-13', '1-20', '1-14'].map((at) => within(r.day(at)).queryAllByTestId('calendar-dot', { includeHiddenElements: true }).length)).toEqual([1, 1, 0]);
    expect(ground(r.day('1-13'), 'calendar-dot')).toBe(gold[400]);
    expect(['1-22', '1-24', '1-31', '12-30'].map((at) => words(r.day(at)))).toEqual([['22', 'Off'], ['24', '1'], ['31'], ['30']]);
    expect(looks(r.day('12-30'), '30').color).toBe(lightTokens.textMuted);
    expect(r.queryAllByText(/Family/, { includeHiddenElements: true })).toHaveLength(0);
  });

  it('5: today is underlined in camel, the chosen day filled forest; a turn chooses the first day with a session, else the 1st; a grey day turns the month', async () => {
    const tick = jest.spyOn(HapticService, 'selection');
    const r = await mount();
    const fill = (at: string) => ground(r.day(at), 'calendar-number');
    expect([fill('1-13'), looks(r.day('1-13'), '13').color, looks(r.day('1-13'), '13').textDecorationLine]).toEqual([lightTokens.accent, lightTokens.textOnAccent, undefined]);
    tick.mockClear();
    await r.tap('1-14');
    expect([tick.mock.calls.length, fill('1-14'), fill('1-13'), looks(r.day('1-13'), '13').textDecorationLine, looks(r.day('1-13'), '13').textDecorationColor]).toEqual([1, lightTokens.accent, undefined, 'underline', colors.camel]);
    await r.arrow('Next month');
    expect([r.chosen(), r.below()[0]]).toEqual([['2-3'], 'Wednesday, February 3']);
    await r.arrow('Next month');
    expect([r.chosen(), r.below()]).toEqual([['3-1'], ['Monday, March 1', 'No sessions on Monday.']]);
    await r.arrow('Today');
    await r.tap('12-30');
    expect([r.top()[0], r.chosen(), r.below().slice(0, 1)]).toEqual(['December 2026', ['12-30'], ['Wednesday, December 30']]);
  });

  it('5: a day that was chosen for the coach stays when its session goes; over midnight today is the new day, in a new month too', async () => {
    const r = await mount();
    await r.arrow('Next month');
    server = (from, to) => { const m = monthOf(from, to); return { ...m, sessions: m.sessions.filter((s) => !s.id.startsWith('feb-3')) }; };
    await wait(61_000);
    expect([r.chosen(), r.below()]).toEqual([['2-3'], ['Wednesday, February 3', 'No sessions on Wednesday.']]);
    await r.arrow('Today');
    await r.tap('1-14');
    await r.tap('1-13'); // today by a tap is today too
    await act(async () => jest.setSystemTime(jan('14 0:10')));
    await wait(30_000);
    expect([r.chosen(), r.bar()]).toEqual([['1-14'], ['Previous month', 'Next month']]);
    await act(async () => jest.setSystemTime(new Date(2027, 1, 1, 0, 10)));
    await wait(30_000);
    expect([r.top()[0], r.chosen()]).toEqual(['February', ['2-1']]);
  });

  it('6: one line for the marks under the grid', async () => {
    const r = await mount();
    expect(words(r.getByTestId('calendar-marks', { includeHiddenElements: true }))).toEqual(['5', 'Sessions that day', 'Request']);
    expect(r.queryAllByText('5')).toHaveLength(0); // a sample, not a fact: a screen reader passes it by
  });

  it('7: the chosen day whole: its head, then each row with a second line only when there is something to know', async () => {
    const r = await mount();
    await r.tap('1-14');
    expect(r.getByRole('header', { name: /^Thursday, January.14$/ })).toBeTruthy();
    const rows = () => r.queryAllByTestId(ROWS).map((n) => n.props.accessibilityLabel);
    expect(rows()).toEqual(['8:00 AM, Ben, Strength session', '9:30 AM, Eve, Check-in call, No call link yet', '11:00 AM, Gus, Form review', '1:00 PM, Ivy, Strength session', '2:30 PM, Leo, Check-in call', '4:00 PM, Ruth, Form review']);
    expect(r.below().slice(1, 6)).toEqual(['8:00 AM', 'Ben \u00B7 Strength session', '9:30 AM', 'Eve \u00B7 Check-in call', 'No call link yet']);
    await r.tap('1-12');
    expect(rows()[0]).toBe('8:00 AM, Ben, Check-in call, Missed');
    expect(rows()[1]).toBe('9:30 AM, Ben, Check-in call, Done');
    await r.tap('1-13');
    expect(rows()).toEqual(['9:00 AM, Ana, Check-in call, Ended 9:30', '10:00 AM, Maya, Form review', '1:00 PM, Jordan, Strength session, No call link yet', '3:30 PM, Nina asks for a check-in call']);
    expect([looks(r.getByTestId('calendar-month-day'), 'Nina asks for a check-in call').color, looks(r.getByTestId('calendar-month-day'), 'Jordan \u00B7 Strength session').color]).toEqual([lightTokens.data.peakInk, lightTokens.textPrimary]);
  });

  it.each([
    ['one to come', '1-14', 'eve', 'Sam\u2019s week', 'calendar-row-eve', true], ['one that ended today', '1-13', 'ana', 'Sam\u2019s week', 'calendar-row-ana', true],
    ['one of another week', '1-20', 'jan-20-1', 'Sam\u2019s week', null, null], ['one that was, earlier this week', '1-11', 'jan-11-0', 'Monday, Jan 11', null, null], ['a request', '1-13', 'nina', 'Requests', null, null],
  ])('7: a press on %s leads to where it can be answered', async (_name, day, id, title, opened, expanded) => {
    const r = await mount();
    await r.tap(day);
    await fireEvent.press(r.getByTestId(`calendar-month-row-${id}`));
    await wait(10);
    expect(r.getAllByRole('header')[0].props.children).toBe(title);
    if (opened) expect([r.getByTestId(opened).props.accessibilityState.expanded, r.has('calendar-open')]).toEqual([expanded, true]);
    if (id === 'jan-20-1') expect([r.top().join(' '), r.bar()]).toEqual([expect.stringContaining('Jan 18 to 24'), ['Previous week', 'Next week', 'This week']]);
    await r.open('month');
    expect(r.chosen()).toEqual([day]);
  });

  it('7: from a week beyond the 52 of the tab Week its arrows lead back, and no further away', async () => {
    const r = await mount();
    for (let i = 0; i < 12; i += 1) await r.arrow('Next month');
    server = only(row('far', new Date(2028, 0, 31, 9)));
    await wait(61_000);
    await r.tap('1-31');
    await fireEvent.press(r.getByTestId('calendar-month-row-far'));
    await wait(10);
    const range = () => r.top()[1].split(' \u00B7 ')[0];
    expect(range()).toBe('Jan 31 to Feb 6');
    await r.arrow('Next week');
    expect(range()).toBe('Jan 31 to Feb 6');
    await r.arrow('Previous week');
    expect(range()).toBe('Jan 24 to 30');
  });

  it('8: a day off says so over its rows with the coach\u2019s own note, and an empty day says that it is empty', async () => {
    const r = await mount();
    await r.tap('1-22');
    expect(r.below()).toEqual(['Friday, January 22', 'Day off \u00B7 Family', 'No sessions on Friday.']);
    await r.tap('1-24');
    expect(r.below()).toEqual(['Sunday, January 24', 'Day off', 'No sessions on Sunday.']);
    server = () => ({ sessions: [row('one', jan('22 9:00'))], days_off: [{ date: '2027-01-22', note: 'Family' }] });
    await wait(61_000);
    await r.tap('1-22');
    expect(r.below()).toEqual(['Friday, January 22', 'Day off \u00B7 Family', '9:00 AM', 'Ben \u00B7 Check-in call']);
    await r.tap('1-14');
    expect(r.below()).toEqual(['Thursday, January 14', 'No sessions on Thursday.']);
  });

  it('9: a screen reader hears each day whole and which one is chosen, and no head letters', async () => {
    const r = await mount();
    await r.tap('1-14');
    expect(['1-14', '1-13', '1-20', '1-22', '1-31', '1-2', '12-30'].map((at) => r.day(at).props.accessibilityLabel)).toEqual([
      'Thursday, January 14, 6 sessions', 'Wednesday, January 13, today, 3 sessions, 1 request', 'Wednesday, January 20, 4 sessions, 1 request', 'Friday, January 22, day off',
      'Sunday, January 31, no sessions', 'Saturday, January 2, 1 session', 'Wednesday, December 30']);
    expect([r.day('1-14').props.accessibilityState.selected, r.day('1-13').props.accessibilityState.selected]).toEqual([true, false]);
    expect(r.queryAllByText(/^[MTWFS]$/)).toHaveLength(0);
    expect(r.queryAllByText(/^[MTWFS]$/, { includeHiddenElements: true })).toHaveLength(7);
    for (const b of r.getAllByRole('button')) expect(within(b).queryAllByRole('button')).toHaveLength(0);
  });
});

describe('7: a session pressed in the month and the week in hand', () => {
  const calendar = (sessions: (from: Date) => CoachingSession[] | Promise<CoachingSession[]>) => api.getCoachCalendar.mockImplementation(async (from, to) => (
    { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: await sessions(new Date(from)) }));
  const slim = (s: CoachingSession) => row(s.id, new Date(s.start_at), (+new Date(s.end_at) - +new Date(s.start_at)) / 60_000, { client_id: s.client_id, client_name: s.client_name, status: s.status, name: s.title, meeting_link_status: s.meeting_link_status });
  const zoe = one('Zoe Ray', 'Check-in call', '21 9:00', '21 9:30', LINK);
  /** The page after a press in the month on `s`, of which the week read a moment ago said `then`; what is asked from then on waits for `come`. */
  async function visit(s: CoachingSession, then: CoachingSession[]) {
    const monday = +jan('11') + Math.floor((+new Date(s.start_at) - +jan('11')) / (7 * 86_400_000)) * 7 * 86_400_000;
    let first = true;
    let come: (sessions: CoachingSession[]) => void = () => undefined;
    calendar((from) => {
      if (+from !== monday) return weekOf(from).sessions;
      if (first) { first = false; return then; }
      return new Promise((ok) => { come = ok; });
    });
    server = (from, to) => { const m = monthOf(from, to); return { ...m, sessions: [...m.sessions!, slim(s)] }; };
    const r = await mount('week');
    const label = monday > +jan('11') ? 'Next week' : 'Previous week';
    if (monday !== +jan('11')) { await r.arrow(label); await r.arrow('This week'); }
    await r.open('month');
    await r.tap(`1-${new Date(s.start_at).getDate()}`);
    const asked = api.getCoachCalendar.mock.calls.length;
    await fireEvent.press(r.getByTestId(`calendar-month-row-${s.id}`));
    await wait(10);
    const line = () => r.getByTestId(`calendar-row-${s.id}`);
    /** Whether the row is a button, what stands under it and what else can be pressed there. */
    const offers = () => [line().props.accessibilityRole === 'button', r.has('calendar-open'), r.queryAllByRole('button').map((b) => String(b.props.testID)).filter((id) => id.endsWith(`-${s.id}`))];
    return { ...r, line, offers, asked: () => api.getCoachCalendar.mock.calls.length - asked, answer: async (sessions: CoachingSession[]) => { await act(async () => come(sessions)); await wait(10); } };
  }

  it('a week that does not hold it yet is read again at once: until then its row stands with nothing to press, then its link and its buttons come', async () => {
    const r = await visit(zoe, []);
    expect([r.offers(), r.line().props.accessibilityLabel, r.asked()]).toEqual([[false, false, []], 'Thu 21, 9:00 AM, Zoe, Check-in call', 1]);
    await r.answer([zoe]);
    expect([r.line().props.accessibilityState.expanded, r.getByTestId('coach-call-link-zoe').props.value]).toEqual([true, LINK.video_url]);
    expect(r.offers()).toEqual([true, true, ['calendar-row-zoe', 'coach-save-link-zoe', 'coach-cancel-session-zoe']]);
  });

  it('one that has ended without its answer: no Mark done before the week holds it, then its two buttons', async () => {
    const ended = one('Zoe Ray', 'Check-in call', '7 9:00', '7 9:30', LINK);
    const r = await visit(ended, []);
    expect(r.offers()).toEqual([false, false, []]);
    await r.answer([ended]);
    expect(r.offers()).toEqual([true, true, ['calendar-row-zoe', 'coach-no-show-zoe', 'coach-complete-zoe']]);
  });

  it.each([['done', 'completed', 'Done', false], ['missed', 'no_show', 'Missed', false], ['done, and the week in hand has it', 'completed', 'Done', true]] as const)('one that is %s stands there at once, closed, and stays closed', async (_name, status, says, held) => {
    const over = one('Zoe Ray', 'Check-in call', '7 9:00', '7 9:30', { ...LINK, status });
    const r = await visit(over, held ? [over] : []);
    expect([r.offers(), r.line().props.accessibilityLabel]).toEqual([[false, false, []], `Thu 7, 9:00 AM, Zoe, Check-in call, ${says}`]);
    if (held) await wait(61_000);
    await r.answer([over]);
    expect([r.offers(), r.line().props.accessibilityLabel]).toEqual([[false, false, []], `Thu 7, 9:00 AM, Zoe, Check-in call, ${says}`]);
    await wait(61_000);
    await r.answer([]); // from then on it is a row as any other
    expect(r.has('calendar-row-zoe')).toBe(false);
  });

  it.each([['the week in hand still had it', [zoe]], ['the week in hand never had it', []]] as const)('one that is gone says so and offers nothing: %s', async (_name, then) => {
    const r = await visit(zoe, [...then]);
    expect(r.has('calendar-open')).toBe(then.length > 0);
    await wait(61_000);
    await r.answer([]);
    expect([r.offers(), r.line().props.accessibilityLabel]).toEqual([[false, false, []], 'Zoe, Check-in call, No longer at this time.']);
  });

  it('once a read after the press has held it, a half typed link stays when the session goes, as in a row opened on Week', async () => {
    const r = await visit(zoe, []);
    await r.answer([zoe]);
    await fireEvent.changeText(r.getByTestId('coach-call-link-zoe'), 'https://half');
    await wait(61_000);
    await r.answer([]);
    expect([words(r.getByTestId('calendar-week-card')).includes('No longer at this time.'), r.getByTestId('coach-call-link-zoe').props.value]).toEqual([true, 'https://half']);
  });

  it('one that stands on another day of this week by now has gone from the day that was pressed', async () => {
    const [was, is] = [one('Zoe Ray', 'Check-in call', '11 9:00', '11 9:30', { ...LINK, status: 'completed' }), one('Zoe Ray', 'Check-in call', '12 9:00', '12 9:30', { ...LINK, status: 'completed' })];
    const r = await visit(was, [is]);
    expect([r.getAllByRole('header')[0].props.children, r.offers()]).toEqual(['Monday, Jan 11', [false, false, []]]);
    await r.answer([is]);
    expect([r.offers(), r.line().props.accessibilityLabel]).toEqual([[false, false, []], expect.stringContaining('No longer at this time.')]);
  });

  it('a client who asks to move a session: in the words of the request the page has in hand, else as the month has it', async () => {
    const nina = { ...weekOf(jan('11')).sessions.find((s) => s.id === 'nina')!, moved_from_start_at: jan('12 9:00').toISOString(), moved_by_role: 'client' as const };
    api.listMySessions.mockImplementation(async (_n, o) => (o?.status?.includes('requested') ? [nina] : []));
    const r = await mount();
    expect([r.getByTestId('calendar-month-row-nina').props.accessibilityLabel, r.below().slice(-1)]).toEqual(['3:30 PM, Nina asks to move a check-in call here', ['Nina asks to move a check-in call here']]);
    await r.tap('1-20');
    expect(r.getByTestId('calendar-month-row-tara').props.accessibilityLabel).toBe('5:00 PM, Tara asks for a strength session');
  });

  it('back on the page after ten minutes elsewhere the month that stands is asked for once', async () => {
    const r = await mount();
    await r.say('blur');
    await wait(600_000);
    const before = reads().length;
    await r.say('focus');
    await wait(1000);
    expect(reads().slice(before).filter((one) => one === 'Dec 28')).toHaveLength(1);
  });
});

describe('11: a month that is not there', () => {
  it('loading: the grid with its days stands, says no number, and the counts come in', async () => {
    let come: (m: Month) => void = () => undefined;
    server = () => new Promise((ok) => { come = ok; });
    const r = await mount();
    expect([r.top(), r.getAllByLabelText('Loading your month').length, r.day('1-14').props.accessibilityLabel, words(r.day('1-14'))]).toEqual([['January'], 1, 'Thursday, January 14', ['14']]);
    await r.tap('1-14');
    await act(async () => come(monthOf(jan('1'), jan('31'))));
    await wait(1);
    expect([r.top()[1], r.chosen(), r.below()[0], r.queryAllByLabelText('Loading your month').length]).toEqual(['79 sessions \u00B7 2 requests', ['1-14'], 'Thursday, January 14', 0]);
  });

  it.each([['500', () => refused(500), 'Your sessions are safe. Try again in a moment.'], ['no signal and nothing saved', () => offline, 'Your sessions are safe. Check your connection and try again.']])(
    'failed (%s): one white card under the grid with Try again, no number and no empty sentence; the grid and the tabs stand', async (_name, fails, line) => {
      server = fails as never;
      const r = await mount();
      await wait(10);
      const card = () => words(r.getByTestId('calendar-failed'));
      expect(card().slice(0, 2)).toEqual(['Your month did not load.', line]);
      expect([r.top(), r.has('calendar-month'), r.tabs()[2], r.has('calendar-month-day')]).toEqual([['January'], true, 'Month *', false]);
      let come: (m: Month) => void = () => undefined;
      server = () => new Promise((ok) => { come = ok; });
      await fireEvent.press(r.getByRole('button', { name: 'Try again' }));
      await wait(10);
      expect([card()[0], r.queryAllByLabelText('Loading your month').length]).toEqual(['Your month did not load.', 0]); // it stands while it is tried again
      await act(async () => come(monthOf(jan('1'), jan('31'))));
      await wait(1);
      expect([r.top()[1], r.has('calendar-failed')]).toEqual(['79 sessions \u00B7 2 requests', false]);
    });

  it('offline with a saved month it says so under the grid; pulling down and back in view it reads again', async () => {
    const r = await mount();
    server = () => offline;
    await r.say('blur');
    await r.say('focus');
    await wait(10);
    expect(words(r.getByTestId('coach-calendar')).filter((t) => /offline/.test(t))).toEqual(['You\u2019re offline. This is your month as of 9:41 AM.']);
    expect(r.below()[0]).toBe('Wednesday, January 13');
    server = monthOf;
    const before = reads().length;
    await act(async () => { r.getByTestId('coach-calendar').props.refreshControl.props.onRefresh(); });
    await wait(10);
    expect([reads().length - before, words(r.getByTestId('coach-calendar')).filter((t) => /offline/.test(t))]).toEqual([1, []]);
    await r.say('blur');
    await r.say('focus');
    expect(reads().length - before).toBe(2);
  });
});

describe('attacks', () => {
  it('ten months fast and back: each month is asked for once at most, and what stands is right', async () => {
    const r = await mount();
    for (let i = 0; i < 10; i += 1) await fireEvent.press(within(r.getByTestId('bar')).getByLabelText('Next month'));
    await wait(10);
    expect([r.top()[0], r.chosen()]).toEqual(['November', ['11-1']]);
    for (let i = 0; i < 10; i += 1) await fireEvent.press(within(r.getByTestId('bar')).getByLabelText('Previous month'));
    await wait(10);
    expect([r.top(), r.chosen()]).toEqual([['January', '79 sessions \u00B7 2 requests'], ['1-13']]);
    expect(Math.max(...reads().map((at) => reads().filter((one) => one === at).length))).toBe(1);
  });

  it('a turn while a read is under way: the older answer comes last and changes nothing of the month that stands', async () => {
    const slow: Record<string, (m: Month) => void> = {};
    server = (from) => new Promise((ok) => { slow[from.toDateString().slice(4, 10)] = ok; });
    const r = await mount();
    await r.arrow('Next month');
    await act(async () => slow['Feb 01'](monthOf(new Date(2027, 1, 1), new Date(2027, 2, 1))));
    await wait(1);
    expect([r.top(), r.chosen()]).toEqual([['February', '3 sessions'], ['2-3']]);
    await act(async () => slow['Dec 28'](monthOf(new Date(2026, 11, 28), new Date(2027, 1, 1))));
    await wait(1);
    expect([r.top(), r.chosen()]).toEqual([['February', '3 sessions'], ['2-3']]);
    await r.arrow('Previous month');
    expect(r.top()).toEqual(['January', '79 sessions \u00B7 2 requests']);
  });

  it('a session cancelled on another tab has left the month at once; what changes the sessions has the month read again when its tab stands', async () => {
    const go = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    api.cancelSession.mockResolvedValue({ id: 'jordan' } as CoachingSession);
    const r = await mount();
    await r.open('week');
    await fireEvent.press(r.getByTestId('calendar-row-jordan'));
    await fireEvent.press(r.getByTestId('coach-cancel-session-jordan'));
    await act(async () => go.mock.calls[0][2]?.[1].onPress?.());
    await wait(10);
    await r.open('month');
    expect([r.top()[1], words(r.day('1-13'))]).toEqual(['78 sessions \u00B7 2 requests', ['13', '2']]);
    await r.open('week');
    const before = reads().length;
    await act(async () => { await r.client.invalidateQueries({ queryKey: ['scheduling', 'sessions'] }); }); // as each booking, move and answer does
    expect(reads()).toHaveLength(before);
    await r.open('month');
    expect(reads()[before]).toBe('Dec 28');
  });

  it('a session moved on the tab Week stands on its new day at once, in the words the month has after its next read', async () => {
    const [start_at, end_at] = [jan('15 16:00').toISOString(), jan('15 17:00').toISOString()];
    const jordan = weekOf(jan('11')).sessions.find((s) => s.id === 'jordan')!;
    let held: CoachingSession = { ...jordan, reschedulable: true, session_type: null }; // without a kind: its title says what it is
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: [held] }));
    api.getOpenSlots.mockResolvedValue({ coach_id: 'coach-1', timezone: 'UTC', generated_at: '', slots: [{ start_at, end_at }] });
    api.getAvailability.mockResolvedValue([]);
    api.listSessionTypes.mockResolvedValue([]);
    api.rescheduleSession.mockImplementation(async () => { held = { ...held, start_at, end_at, moved_from_start_at: jordan.start_at, moved_by_role: 'coach' }; return held; });
    const r = await mount();
    await r.open('week');
    server = () => new Promise(() => undefined); // no month comes any more
    for (const testID of ['calendar-row-jordan', 'coach-move-session-jordan', 'time-day-2027-01-15', `time-${start_at}`, 'coach-move-send-jordan']) { await fireEvent.press(r.getByTestId(testID)); await wait(500); }
    expect(api.rescheduleSession).toHaveBeenCalledTimes(1);
    await r.open('month');
    await r.tap('1-15');
    expect([r.top()[1], words(r.day('1-13')), words(r.day('1-15')), r.below().slice(-3)]).toEqual(['79 sessions \u00B7 2 requests', ['13', '2'], ['15', '4'], ['4:00 PM', 'Jordan \u00B7 Strength session', 'No call link yet']]);
  });

  it('40 sessions on one day and 300 in the month, over midnight, without a name, and two with one first name', async () => {
    const many = Array.from({ length: 40 }, (_, i) => row(`d${i}`, jan(`14 ${6 + Math.floor(i / 4)}:${(i % 4) * 15}`), 15));
    const rest = Array.from({ length: 256 }, (_, i) => row(`m${i}`, jan(`${15 + (i % 16)} 9:00`)));
    const jo = { status: 'scheduled' as const, name: 'Form review' };
    server = only(row('late', jan('13 23:30'), 60, { client_name: null, client_id: null as never }), ...many, ...rest,
      row('a', jan('2 9:00'), 30, { ...jo, client_name: 'Jo Li', client_id: 'x' }), row('b', jan('3 9:00'), 30, { ...jo, client_name: 'Jo Hall', client_id: 'y' }), row('c', jan('3 10:00'), 30, { client_name: '', status: 'requested' }));
    const r = await mount();
    expect([r.top()[1], words(r.day('1-14')), words(r.day('1-13')), r.below()]).toEqual(['299 sessions \u00B7 1 request', ['14', '40'], ['13', '1'], ['Wednesday, January 13', '11:30 PM', 'Your client \u00B7 Check-in call']]);
    await r.tap('1-14');
    expect(r.queryAllByTestId(ROWS)).toHaveLength(40);
    await r.tap('1-3');
    expect(r.below().slice(1)).toEqual(['9:00 AM', 'Jo H. \u00B7 Form review', 'Ended 9:30', '10:00 AM', 'Your client asks for a check-in call']);
  });
});
