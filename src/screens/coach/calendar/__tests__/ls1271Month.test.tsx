/** LS lens, round 1 of growth-project-mobile#1271: attacks on the tab Month. The frame of the page is the one of monthPage.test.tsx. */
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
import { LINK, NOW, asks, jan, one, weekOf } from '../../../../testSupport/coachDay';
import { createIdentityPersistence } from '../../../../services/queryClient';
import { leaveCache } from '../../../../testSupport/leftCache';
import { gridOf } from '../calendarMonth';
import { dayAt } from '../calendarWeek';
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

const calendar = (sessions: (from: Date) => CoachingSession[]) => api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: sessions(new Date(from)) }));
const slim = (s: CoachingSession, over = {}) => row(s.id, new Date(s.start_at), (+new Date(s.end_at) - +new Date(s.start_at)) / 60_000, { client_id: s.client_id, client_name: s.client_name, status: s.status, name: s.title, meeting_link_status: s.meeting_link_status, ...over });
const press = async (r: Awaited<ReturnType<typeof mount>>, id: string) => { await fireEvent.press(r.getByTestId(id)); await wait(10); };

describe('LS: a press on a session', () => {
  const zoe = one('Zoe Ray', 'Check-in call', '21 9:00', '21 9:30', LINK);
  it('LS1 a session booked since the coach looked at that week: its row opens with the call link it has', async () => {
    let booked = false;
    calendar((from) => (+from === +jan('18') ? (booked ? [zoe] : []) : weekOf(from).sessions));
    const r = await mount('week');
    await r.arrow('Next week'); await r.arrow('This week');
    await wait(120_000);
    booked = true;
    server = (from, to) => { const m = monthOf(from, to); return { ...m, sessions: [...m.sessions, slim(zoe)] }; };
    await r.open('month'); await r.tap('1-21');
    await press(r, 'calendar-month-row-zoe');
    await wait(1000);
    expect(r.top().join(' ')).toContain('1 session'); // the week has been read again and holds it
    expect(r.getByTestId('coach-call-link-zoe').props.value).toBe(LINK.video_url);
  });
  it('LS1b the same with the week not in hand: the box has the link', async () => {
    calendar((from) => (+from === +jan('18') ? [zoe] : weekOf(from).sessions));
    server = (from, to) => { const m = monthOf(from, to); return { ...m, sessions: [...m.sessions, slim(zoe)] }; };
    const r = await mount(); await r.tap('1-21');
    await press(r, 'calendar-month-row-zoe');
    expect([r.getByTestId('calendar-row-zoe').props.accessibilityState.expanded, r.getByTestId('coach-call-link-zoe').props.value]).toEqual([true, LINK.video_url]);
  });
  it('LS2 a session that is gone by then: the week stands, and the row says so', async () => {
    calendar((from) => (+from === +jan('18') ? [] : weekOf(from).sessions));
    const r = await mount(); await r.tap('1-20');
    await press(r, 'calendar-month-row-jan-20-0' );
    expect([r.has('calendar-open'), words(r.getByTestId('coach-calendar')).filter((t) => /No longer|No sessions/.test(t))]).toEqual([false, ['No longer at this time.']]);
  });
  it('LS3 under way since before midnight, on Thursday and on a Monday: one count, on the day it began, and the row is open', async () => {
    for (const [now, start, back] of [['14 0:10', '13 23:30', null], ['18 0:10', '17 23:30', 'This week']] as const) {
      const late = one('Late Lee', 'Call', start, start.replace('13 23:30', '14 0:30').replace('17 23:30', '18 0:30'), LINK);
      calendar((from) => (new Date(late.start_at) >= from && new Date(late.start_at) < dayAt(from, 7) ? [late] : []));
      server = only(slim(late));
      jest.setSystemTime(jan(now));
      const r = await mount();
      expect([r.top()[1], words(r.day(`1-${start.slice(0, 2)}`)), words(r.day(`1-${now.slice(0, 2)}`))]).toEqual(['1 session', [start.slice(0, 2), '1'], [now.slice(0, 2)]]);
      await r.tap(`1-${start.slice(0, 2)}`);
      await press(r, 'calendar-month-row-late');
      expect([r.getByTestId('calendar-row-late').props.accessibilityState.expanded, r.bar().includes('This week')]).toEqual([true, !!back]);
      await cleanup();
    }
  });
  it.each([['back', 'Previous month', new Date(2026, 0, 1, 9), '1-1', 'Dec 29 to Jan 4'], ['on', 'Next month', new Date(2028, 0, 31, 9), '1-31', 'Jan 31 to Feb 6']] as const)('LS4 twelve months %s, the last day there is: the right week with the row open, and This week leads home', async (_n, arrow, start, day, range) => {
    const far = { ...one('Far Fay', 'Call', '1', '1', LINK), start_at: start.toISOString(), end_at: new Date(+start + 1_800_000).toISOString() } as CoachingSession;
    calendar((from) => (start >= from && start < dayAt(from, 7) ? [far] : []));
    server = only(slim(far));
    const r = await mount();
    for (let i = 0; i < 12; i += 1) await r.arrow(arrow);
    await r.tap(day);
    await press(r, 'calendar-month-row-far');
    expect([r.top()[1].split(' \u00B7 ')[0], r.getByTestId('calendar-row-far').props.accessibilityState.expanded]).toEqual([range, true]);
    await r.open('day'); await r.arrow('Today'); await r.open('week');
    expect(r.top()[1]).toContain('Jan 11 to 17');
  });
});

describe('LS: what the month says against the week', () => {
  it('LS5 a client who asks to MOVE a session: the month says what the week says', async () => {
    const elena = one('Elena Diaz', 'Form review', '14 10:00', '14 10:30', { ...asks('14 9:00'), moved_by_role: 'client', moved_from_start_at: jan('12 9:00').toISOString() });
    calendar((from) => (+from === +jan('11') ? [elena] : []));
    server = only(slim(elena));
    const r = await mount('week');
    await wait(10);
    const inWeek = words(r.getByTestId('calendar-week-card')).find((t) => /Elena/.test(t))!;
    await r.open('month'); await r.tap('1-14');
    expect(inWeek).toBe('Elena asks to move a form review here');
    expect(r.below().find((t) => /Elena/.test(t))).toContain('asks to move');
  });
  it('LS6 a request that ran out while there is no signal: week and month count the same', async () => {
    const nina = one('Nina Ortiz', 'Check-in call', '14 15:30', '14 16:00', asks('13 9:50'));
    let up = true;
    api.getCoachCalendar.mockImplementation(async (from, to) => { if (!up) throw offline; return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: [nina] }; });
    server = () => (up ? { sessions: [slim(nina)], days_off: [] } : offline);
    const r = await mount();
    expect(r.top()[1]).toBe('1 request');
    up = false;
    await wait(15 * 60_000);
    const month = r.top()[1];
    await r.open('week');
    expect([month, r.has('calendar-week-card')]).toEqual(['No sessions', false]);
  });
  it('LS7 an outcome set on Week stands in the month without a read', async () => {
    api.completeSession.mockResolvedValue({ id: 'ana' } as CoachingSession);
    const r = await mount(); await r.open('week');
    server = () => new Promise(() => undefined);
    await press(r, 'coach-complete-ana');
    await r.open('month');
    expect(r.getByTestId('calendar-month-row-ana').props.accessibilityLabel).toBe('9:00 AM, Ana, Check-in call, Done');
  });
  it('LS8 an answer without days_off and repeats, and names that are missing, draws', async () => {
    server = () => ({ sessions: [{ ...row('x', jan('13 12:00')), repeats: undefined, client_name: undefined } as never], days_off: undefined as never });
    const r = await mount();
    expect([r.top()[1], r.below().slice(-2)]).toEqual(['1 session', ['12:00 PM', 'Your client \u00B7 Check-in call']]);
  });
});

describe('LS: the reads', () => {
  it('LS9 a server without the route: no tab Month stands before a press', async () => {
    server = () => refused(404);
    const r = await mount('week'); await wait(100);
    expect(r.tabs().filter((t) => t.startsWith('Month'))).toEqual([]);
  });
  it('LS10 the same, pressed: the week as it was, word by word, one read, and nothing said', async () => {
    server = () => refused(404);
    const r = await mount('week'); await wait(100);
    const before = words(r.getByTestId('coach-calendar')).filter((t) => t !== 'Month');
    await r.open('month'); await wait(100);
    expect([r.tabs(), words(r.getByTestId('coach-calendar')), r.bar(), reads().length]).toEqual([['Day', 'Week *', 'Requests 1'], before, ['Previous week', 'Next week'], 1]);
  });
  it('LS11 a saved month and a server that has lost the route: the tab goes, the week stands', async () => {
    const r = await mount();
    server = () => refused(404);
    await wait(61_000);
    expect([r.tabs(), r.has('calendar-today')]).toEqual([['Day', 'Week *', 'Requests 1'], true]);
  });
  it('LS12 Month was left open and the coach is on another page of the app for ten minutes: the month is not asked for', async () => {
    const r = await mount();
    await r.say('blur');
    const [months, weeks] = [reads().length, api.getCoachCalendar.mock.calls.length];
    await wait(600_000);
    expect({ months: reads().length - months, weeks: api.getCoachCalendar.mock.calls.length - weeks }).toEqual({ months: 0, weeks: 10 });
  });
  it('LS13 Month stands for ten minutes: one read a minute, and the months beside it are left alone', async () => {
    const r = await mount();
    const before = reads().length;
    await wait(600_000);
    expect([reads().length - before, new Set(reads().slice(before)).size, r.top()[1]]).toEqual([10, 1, '79 sessions \u00B7 2 requests']);
  });
  it.each([[404], [500], [0]])('LS14 the last read of the month before the app was closed failed (%i): on the next start the tab is there, and says that it loads, not that it did not', async (status) => {
    const grid = gridOf(jan('1'));
    const key = ['scheduling', 'sessions', 'me', 'calendar', 'month', grid[0].toISOString(), dayAt(grid[grid.length - 1], 1).toISOString()];
    const pass = (ms: number) => jest.advanceTimersByTimeAsync(ms);
    await leaveCache('coach-1', { id: 'coach-1' }, async (client) => { await client.prefetchQuery({ queryKey: key, queryFn: () => Promise.reject(status ? refused(status) : offline), retry: false, meta: { persist: true } }); }, pass);
    const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
    const kept = createIdentityPersistence('coach-1', { client });
    expect(await kept.restore()).toBe('restored');
    expect(client.getQueryState(key)?.status).toBe('error');
    server = () => new Promise(() => undefined);
    const r = await mount('month', client);
    const seen = [r.tabs()[2], r.has('calendar-failed'), r.queryAllByLabelText('Loading your month').length];
    kept.retire(); await kept.drain();
    expect(seen).toEqual(['Month *', false, 1]);
  });
});

it('LS15 text at 200 percent: today was closed by hand; after another month the word Today brings today back open', async () => {
  const size = { width: 390, height: 844, scale: 3, fontScale: 2 };
  Dimensions.set({ window: size, screen: size });
  const r = await mount();
  const open = () => r.getAllByRole('button').filter((b) => String(b.props.testID).startsWith('calendar-date-') && b.props.accessibilityState.expanded).map((b) => String(b.props.testID).slice(14));
  expect(open()).toEqual(['1-13']);
  await r.tap('1-13');
  expect(open()).toEqual([]);
  await r.arrow('Next month'); await r.arrow('Today');
  expect(open()).toEqual(['1-13']);
});
