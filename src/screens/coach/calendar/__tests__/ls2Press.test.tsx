/**
 * COACH-MONTH-M: the tab Month of the coach's Calendar on the real page: what is read and when, what a day of the grid
 * shows and says, the chosen day under it, and what stands there while there is no month. The numbers are the points of its order.
 */
import React from 'react';
import { Alert, Dimensions, StyleSheet, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachMonth, CoachingSession } from '../../../../api/schedulingApi';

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


const slim = (s: CoachingSession) => row(s.id, new Date(s.start_at), (+new Date(s.end_at) - +new Date(s.start_at)) / 60_000, { client_id: s.client_id, client_name: s.client_name, status: s.status, name: s.title, meeting_link_status: s.meeting_link_status });
type Week = (from: Date, nth: number) => CoachingSession[] | Error | Promise<CoachingSession[] | Error>;
const asked: Record<string, number> = {};
function calendar(week: Week) {
  for (const k of Object.keys(asked)) delete asked[k];
  api.getCoachCalendar.mockImplementation(async (from, to) => {
    const key = new Date(from).toDateString().slice(4, 10);
    asked[key] = (asked[key] ?? 0) + 1;
    const sessions = await week(new Date(from), asked[key]);
    if (sessions instanceof Error) throw sessions;
    return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions };
  });
}
let extra: CoachingSession[] = [];
const plus = () => { server = (from, to) => { const m = monthOf(from, to); return { ...m, sessions: [...m.sessions!, ...extra.filter((s) => new Date(s.start_at) >= from && new Date(s.start_at) < to).map(slim)] }; }; };
const zoe = one('Zoe Ray', 'Check-in call', '21 9:00', '21 9:30', LINK);
const yan = one('Yan Ito', 'Form review', '22 9:00', '22 9:30', { video_url: 'https://meet.example.com/yan', meeting_link_status: 'ready' });
const on18 = (d: Date) => +d === +jan('18');
type Page = Awaited<ReturnType<typeof mount>>;
const touch = (r: Page, id: string) => r.queryAllByRole('button').map((b) => String(b.props.testID)).filter((t) => t.endsWith(`-${id}`));
const open = (r: Page) => r.queryAllByTestId('calendar-open').length;
const link = (r: Page, id: string) => r.queryByTestId(`coach-call-link-${id}`)?.props.value;
const pressIn = async (r: Page, day: string, id: string) => { await r.tap(day); await fireEvent.press(r.getByTestId(`calendar-month-row-${id}`)); await wait(10); };
beforeEach(() => { extra = [zoe, yan]; plus(); });

describe('LS2: the press in the month', () => {
  it('P1 while its week is being read for the first time: nothing to press, one read, then its link', async () => {
    let come: (s: CoachingSession[]) => void = () => undefined;
    calendar((d) => (on18(d) ? new Promise((ok) => { come = ok; }) : weekOf(d).sessions));
    const r = await mount();
    await pressIn(r, '1-21', 'zoe');
    expect([touch(r, 'zoe'), open(r), r.tabs()[1], asked['Jan 18']]).toEqual([[], 0, 'Week *', 1]);
    await act(async () => come([zoe])); await wait(10);
    expect([link(r, 'zoe'), open(r), asked['Jan 18']]).toEqual([LINK.video_url, 1, 1]);
  });
  it('P2 the read fails and there is no week: the card alone; Try again brings the session with its link', async () => {
    let ok = false;
    calendar((d) => (on18(d) ? (ok ? [zoe] : refused(500)) : weekOf(d).sessions));
    const r = await mount();
    await pressIn(r, '1-21', 'zoe'); await wait(3000);
    expect([touch(r, 'zoe'), open(r), r.has('calendar-failed')]).toEqual([[], 0, true]);
    ok = true;
    await fireEvent.press(r.getByRole('button', { name: /Try again/ })); await wait(100);
    expect([link(r, 'zoe'), open(r)]).toEqual([LINK.video_url, 1]);
  });
  it.each([['offline', offline], ['500', refused(500)]] as const)('P3 the read fails (%s) over a week without it: the row stands bare, says nothing false, and gets its link when a read comes', async (_n, err) => {
    let now: 'first' | 'fails' | 'ok' = 'first';
    calendar((d) => (on18(d) ? (now === 'first' ? [] : now === 'fails' ? err : [zoe]) : weekOf(d).sessions));
    const r = await mount('week');
    await r.arrow('Next week'); await r.arrow('This week'); await r.open('month');
    now = 'fails';
    await pressIn(r, '1-21', 'zoe'); await wait(5000);
    expect([touch(r, 'zoe'), open(r), r.getByTestId('calendar-row-zoe').props.accessibilityLabel]).toEqual([[], 0, 'Thu 21, 9:00 AM, Zoe, Check-in call']);
    now = 'ok';
    await wait(61_000);
    expect([link(r, 'zoe'), open(r)]).toEqual([LINK.video_url, 1]);
  });
  it('P4 two sessions pressed at once, and one pressed twice: one row open, the last', async () => {
    calendar((d) => (on18(d) ? [zoe, yan] : weekOf(d).sessions));
    extra = [zoe, { ...yan, start_at: jan('21 10:00').toISOString(), end_at: jan('21 10:30').toISOString() }];
    const r = await mount();
    await r.tap('1-21');
    const [a, b] = ['zoe', 'yan'].map((id) => r.getByTestId(`calendar-month-row-${id}`));
    await act(async () => { void fireEvent.press(a); void fireEvent.press(b); });
    await wait(10);
    expect([open(r), link(r, 'yan'), link(r, 'zoe')]).toEqual([1, 'https://meet.example.com/yan', undefined]);
    await r.open('month');
    const c = r.getByTestId('calendar-month-row-zoe');
    await act(async () => { void fireEvent.press(c); void fireEvent.press(c); });
    await wait(10);
    expect([open(r), link(r, 'zoe'), link(r, 'yan')]).toEqual([1, LINK.video_url, undefined]);
  });
  it('P5 one cancelled a minute ago, then back and another: the first leaves nothing behind', async () => {
    calendar((d) => (on18(d) ? [yan] : weekOf(d).sessions));
    const r = await mount();
    await pressIn(r, '1-21', 'zoe');
    expect([touch(r, 'zoe'), open(r), r.getByTestId('calendar-row-zoe').props.accessibilityLabel]).toEqual([[], 0, 'Zoe, Check-in call, No longer at this time.']);
    await r.open('month');
    await pressIn(r, '1-22', 'yan');
    expect([r.has('calendar-row-zoe'), open(r), link(r, 'yan')]).toEqual([false, 1, 'https://meet.example.com/yan']);
    await r.open('month');
    await pressIn(r, '1-14', 'ben');
    expect([r.has('calendar-row-yan'), open(r), link(r, 'ben'), r.top()[0]]).toEqual([false, 1, LINK.video_url, 'Sam\u2019s week']);
  });
  it('P6 one moved to another week: gone from the old one; the month read anew leads to the new one', async () => {
    const later = { ...zoe, start_at: jan('28 9:00').toISOString(), end_at: jan('28 9:30').toISOString() };
    calendar((d) => (on18(d) ? [yan] : +d === +jan('25') ? [later] : weekOf(d).sessions));
    const r = await mount();
    extra = [later, yan];
    await pressIn(r, '1-21', 'zoe');
    expect([touch(r, 'zoe'), open(r), r.getByTestId('calendar-row-zoe').props.accessibilityLabel]).toEqual([[], 0, 'Zoe, Check-in call, No longer at this time.']);
    await wait(40_000);
    await r.open('month'); await wait(10);
    await pressIn(r, '1-28', 'zoe');
    expect([open(r), link(r, 'zoe'), r.getByTestId('calendar-row-zoe').props.accessibilityLabel.startsWith('Thu 28')]).toEqual([1, LINK.video_url, true]);
  });
  it('P7 last month: a done one stands closed in its week, one without its answer opens its two buttons', async () => {
    const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
    const done = { ...zoe, status: 'completed' as const, start_at: at(10, 9), end_at: at(10, 10) };
    const mark = { ...yan, start_at: at(11, 9), end_at: at(11, 10) };
    extra = [done, mark];
    calendar((d) => (+d === +new Date(2026, 11, 7) ? [done, mark] : weekOf(d).sessions));
    const r = await mount();
    await r.arrow('Previous month');
    await pressIn(r, '12-10', 'zoe');
    expect([touch(r, 'zoe'), open(r), r.getByTestId('calendar-row-zoe').props.accessibilityLabel]).toEqual([[], 0, 'Thu 10, 9:00 AM, Zoe, Check-in call, Done']);
    await r.open('month');
    expect([r.top()[0].replace(/\u00A0/g, ' '), r.chosen()]).toEqual(['December 2026', ['12-10']]);
    await pressIn(r, '12-11', 'yan');
    expect(touch(r, 'yan')).toEqual(['calendar-row-yan', 'coach-no-show-yan', 'coach-complete-yan']);
  });
  it('P8 a week that comes late, after another session was pressed, changes nothing of the other', async () => {
    let come: (s: CoachingSession[]) => void = () => undefined;
    calendar((d) => (on18(d) ? new Promise((ok) => { come = ok; }) : weekOf(d).sessions));
    const r = await mount();
    await pressIn(r, '1-21', 'zoe');
    await r.open('month');
    await pressIn(r, '1-14', 'ben');
    await act(async () => come([zoe])); await wait(10);
    expect([open(r), link(r, 'ben'), r.has('calendar-row-zoe')]).toEqual([1, LINK.video_url, false]);
  });
  it('P9 a half typed link in a row opened on Week stays through two reads, one with it and one without', async () => {
    let there = true;
    calendar((d) => (on18(d) ? (there ? [zoe] : []) : weekOf(d).sessions));
    const r = await mount('week');
    await r.arrow('Next week');
    await fireEvent.press(r.getByTestId('calendar-row-zoe')); await wait(10);
    await fireEvent.changeText(r.getByTestId('coach-call-link-zoe'), 'https://half');
    await wait(61_000);
    expect(link(r, 'zoe')).toBe('https://half');
    there = false;
    await wait(61_000);
    expect(link(r, 'zoe')).toBe('https://half');
  });
});

describe('LS2: how often the server is asked', () => {
  const days = () => { const n: Record<string, number> = {}; reads().forEach((d) => { n[d] = (n[d] ?? 0) + 1; }); return n; };
  /** The same half hour on the page, on `tab`; the reads of the week and of the month after each step. */
  async function halfHour(tab: 'week' | 'month') {
    calendar((d) => weekOf(d).sessions);
    api.getCoachMonth.mockClear(); api.listMySessions.mockClear();
    const r = await mount('week');
    await waitFor(() => expect(r.getByRole('tab', { name: 'Requests 1' })).toBeTruthy());
    const line: [string, number, number][] = [];
    const say = (what: string) => line.push([what, api.getCoachCalendar.mock.calls.length, api.getCoachMonth.mock.calls.length]);
    say('start');
    if (tab === 'month') await r.open('month'); else await wait(1);
    await wait(50);
    say('opened');
    await r.open('day'); await wait(10_000); await r.open(tab); say('away 10 s and back');
    await r.open('day'); await wait(45_000); await r.open(tab); say('away 45 s and back');
    await wait(300_000); say('5 min in front');
    await r.say('blur'); await wait(600_000); say('10 min behind another page');
    await r.say('focus'); await wait(1000); say('back');
    const shown = days();
    await cleanup();
    return { line, shown };
  }
  it('P10 the week is asked as often as without the month, and the month never behind another page', async () => {
    const plain = await halfHour('week');
    const month = await halfHour('month');
    console.log(`LS2-COUNT week ${JSON.stringify(plain.line)}\nLS2-COUNT month ${JSON.stringify(month.line)}\nLS2-COUNT by month ${JSON.stringify(month.shown)}`);
    expect(month.line.map(([w, n]) => [w, n])).toEqual(plain.line.map(([w, n]) => [w, n]));
    expect(plain.line.every(([, , n]) => n === 0)).toBe(true);
    const of = (what: string) => month.line.find(([w]) => w === what)![2];
    expect([of('opened'), of('away 10 s and back') - of('opened'), of('10 min behind another page') - of('5 min in front')]).toEqual([3, 0, 0]);
    expect(of('back') - of('10 min behind another page')).toBeLessThanOrEqual(3);
  });
});
