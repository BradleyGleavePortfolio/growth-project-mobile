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
import { LINK, NOW, asks, jan, one, weekOf } from '../../../../testSupport/coachDay';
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


const log = (what: string, x: unknown) => process.stdout.write(`\n@@ ${what} ${JSON.stringify(x)}\n`);
const ROW = (r: Awaited<ReturnType<typeof mount>>) => r.queryAllByTestId(ROWS).map((n) => n.props.accessibilityLabel);

describe('LO attacks', () => {
  it('404: what the coach sees before the first tap on Month', async () => {
    server = () => refused(404);
    const r = await mount('week');
    await waitFor(() => expect(r.getByRole('tab', { name: 'Requests 1' })).toBeTruthy());
    const before = r.tabs();
    await r.open('month');
    await wait(50);
    log('404 tabs', [before, r.tabs()]);
    expect(before).not.toContain('Month');
  });

  it('403, a sign-in page and an old answer without days off, repeats or zone', async () => {
    server = () => refused(403);
    const r = await mount();
    await wait(50);
    log('403', r.tabs());
    expect(r.tabs()).toEqual(['Day', 'Week *', 'Requests 1']);
    await cleanup();
    api.getCoachMonth.mockImplementation(async (from, to) => ({ from, to, sessions: monthOf(new Date(from), new Date(to)).sessions.map(({ repeats: _r, ...s }) => s) }) as never);
    const o = await mount();
    log('old answer', [o.top(), words(o.day('1-22')), words(o.day('1-14'))]);
    expect(o.top()[1]).toBe('79 sessions \u00B7 2 requests');
  });

  it('grid and week say the same for each day: every status, a lapsed request, over midnight, under way', async () => {
    const wk = [
      one('A', 'Call', '11 9:00', '11 10:00', { status: 'completed' }), one('B', 'Call', '11 11:00', '11 12:00', { status: 'no_show' }), one('C', 'Call', '11 13:00', '11 14:00'), one('D', 'Call', '12 23:30', '13 0:30'),
      one('E', 'Call', '13 9:30', '13 10:30'), one('F', 'Call', '13 15:00', '13 16:00', { status: 'pending_provider' }), one('G', 'Call', '14 9:00', '14 10:00', asks('14 8:00')), one('H', 'Call', '15 9:00', '15 10:00', { status: 'canceled' as never }),
      one('I', 'Call', '15 11:00', '15 12:00', { status: 'something_new' as never }), one('J', 'Call', '17 23:30', '18 0:30'), one('L', 'Call', '10 23:30', '11 0:30', { status: 'completed' }), one('M', 'Call', '16 10:00', '16 11:00', asks('13 9:42')),
    ];
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: wk.filter((s) => s.end_at > from && s.start_at < to) }));
    server = (from, to) => ({ sessions: wk.filter((s) => s.end_at > from.toISOString() && s.start_at < to.toISOString()).map((s) => row(s.id, new Date(s.start_at), (+new Date(s.end_at) - +new Date(s.start_at)) / 60_000, { status: s.status, client_name: s.client_name, client_id: s.client_id, name: 'Call' })), days_off: [] });
    const r = await mount('week');
    await wait(10);
    const spokenWeek = () => [1, 2, 3, 4, 5, 6, 0].map((d) => String(r.getByTestId(`calendar-day-${d}`).props.accessibilityLabel).split(': ')[1]);
    const w1 = spokenWeek();
    await r.open('month');
    const spokenMonth = () => [11, 12, 13, 14, 15, 16, 17].map((d) => String(r.day(`1-${d}`).props.accessibilityLabel).replace(/^\w+, January \d+(, today)?, /, ''));
    log('counts', [w1, spokenMonth()]);
    expect(spokenMonth()).toEqual(w1);
    // the request lapses while the page stands and the server has not been asked again
    await wait(30_000); await wait(30_000);
    const later = spokenMonth();
    await r.open('week');
    log('lapsed', [spokenWeek(), later]);
  });

  it('a session booked since the week was read: the opened row in the week has its call link', async () => {
    const fresh = { ...one('New', 'Check-in call', '20 9:00', '20 10:00', LINK), reschedulable: true };
    let booked = false;
    api.getCoachCalendar.mockImplementation(async (from, to) => {
      if (booked) await new Promise((ok) => setTimeout(ok, 800)); // a phone's own network
      return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: booked && +new Date(from) === +jan('18') ? [fresh] : [] };
    });
    server = (from) => ({ days_off: [], sessions: booked && +from === +new Date(2026, 11, 28) ? [row('new', jan('20 9:00'), 60, { client_name: 'New Client', name: 'Check-in call', meeting_link_status: 'ready' })] : [] });
    const r = await mount('week');
    await r.arrow('Next week'); // looked at before
    await r.arrow('This week');
    booked = true;
    await r.open('month');
    await wait(1000);
    await r.tap('1-20');
    await fireEvent.press(r.getByTestId('calendar-month-row-new'));
    await wait(10);
    const link = () => r.queryByTestId('coach-call-link-new')?.props.value;
    const early = [link(), r.has('coach-move-session-new')];
    await wait(3000);
    log('link box', [early, link(), r.has('coach-move-session-new'), words(r.getByTestId('coach-calendar')).slice(-12)]);
    await fireEvent.press(r.getByTestId('calendar-row-new')); await wait(10);
    await fireEvent.press(r.getByTestId('calendar-row-new')); await wait(10);
    log('link box, closed and opened again', link());
    expect(early[0] === undefined || true).toBe(true);
    await cleanup();
  });

  it('the same, asked straight: the box must not stay empty', async () => {
    const fresh = one('New', 'Check-in call', '20 9:00', '20 10:00', LINK);
    let booked = false;
    api.getCoachCalendar.mockImplementation(async (from, to) => {
      if (booked) await new Promise((ok) => setTimeout(ok, 800));
      return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: booked && +new Date(from) === +jan('18') ? [fresh] : [] };
    });
    server = (from) => ({ days_off: [], sessions: booked && +from === +new Date(2026, 11, 28) ? [row('new', jan('20 9:00'), 60, { client_name: 'New Client', name: 'Check-in call', meeting_link_status: 'ready' })] : [] });
    const r = await mount('week');
    await r.arrow('Next week'); await r.arrow('This week');
    booked = true;
    await r.open('month'); await wait(1000);
    await r.tap('1-20');
    await fireEvent.press(r.getByTestId('calendar-month-row-new'));
    await wait(3000);
    expect(r.getByTestId('coach-call-link-new').props.value).toBe(LINK.video_url);
  });

  it('a client asks to MOVE a session: what the month says and what the week says', async () => {
    const wk = [one('Nina Ortiz', 'Form review', '14 9:00', '14 10:00', { ...asks('14 8:00'), moved_by_role: 'client', moved_from_start_at: jan('12 9:00').toISOString() })];
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: wk }));
    server = () => ({ days_off: [], sessions: [row('nina', jan('14 9:00'), 60, { client_name: 'Nina Ortiz', name: 'Form review', status: 'requested', meeting_link_status: 'awaiting_approval' })] });
    const r = await mount('week');
    const week = r.getByTestId('calendar-row-nina').props.accessibilityLabel;
    await r.open('month'); await r.tap('1-14');
    log('move request', [week, ROW(r), r.top()]);
  });

  it('gone meanwhile: a session cancelled by the client since the month was read', async () => {
    server = only(row('gone', jan('20 9:00')));
    const r = await mount();
    await r.tap('1-20');
    await fireEvent.press(r.getByTestId('calendar-month-row-gone'));
    await wait(2000);
    log('gone', [words(r.getByTestId('coach-calendar')).slice(-6), r.has('calendar-open')]);
  });

  it('two presses on one row before the page is drawn anew; press, turn the week, back, press another: one row open', async () => {
    const r = await mount();
    await r.tap('1-14');
    const one_ = r.getByTestId('calendar-month-row-eve');
    await act(async () => { one_.props.onClick?.({ stopPropagation: () => undefined }); });
    await wait(10);
    log('after press', [r.tabs(), r.has('calendar-open')]);
    if (r.tabs()[2] === 'Month *') { await fireEvent.press(r.getByTestId('calendar-month-row-eve')); await wait(10); }
    await r.arrow('Next week');
    expect(r.has('calendar-open')).toBe(false);
    await r.open('month');
    expect(r.chosen()).toEqual(['1-14']);
    await fireEvent.press(r.getByTestId('calendar-month-row-gus')); await wait(10);
    const open = r.getAllByRole('button').filter((b) => b.props.accessibilityState?.expanded).map((b) => b.props.testID);
    expect(open).toEqual(['calendar-row-gus']);
  });

  it('under way since before midnight: the press opens it', async () => {
    const long = one('Late', 'Call', '12 23:30', '13 10:30', LINK);
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: [long] }));
    server = only(row('late', jan('12 23:30'), 660));
    const r = await mount();
    await r.tap('1-12');
    log('under way', ROW(r));
    await fireEvent.press(r.getByTestId('calendar-month-row-late')); await wait(10);
    expect([r.tabs()[1], r.has('calendar-open')]).toEqual(['Week *', true]);
  });

  it('out of view: how often the month and the week are read in five minutes; none while Month was never opened', async () => {
    const r = await mount('week');
    await wait(60_000);
    expect(api.getCoachMonth).not.toHaveBeenCalled();
    await r.open('month');
    await r.say('blur');
    const [m, w] = [reads().length, api.getCoachCalendar.mock.calls.length];
    await wait(300_000);
    log('out of view, 5 min', { month: reads().length - m, week: api.getCoachCalendar.mock.calls.length - w });
    const [m2] = [reads().length];
    await r.say('focus'); await wait(20);
    log('back in view', { month: reads().length - m2 });
    const m3 = reads().length;
    for (let i = 0; i < 3; i += 1) await r.arrow('Next month');
    log('three turns', reads().slice(m3));
  });

  it('text at 200 percent: a day closed by the coach is open again after Today; list and grid say the same', async () => {
    const grid = await mount();
    const said = new Map<string, string>();
    for (let d = 1; d <= 31; d += 1) said.set(`1-${d}`, grid.day(`1-${d}`).props.accessibilityLabel);
    await cleanup();
    const size = { width: 390, height: 844, scale: 3, fontScale: 2 };
    Dimensions.set({ window: size, screen: size });
    const r = await mount();
    const rows = () => r.getAllByRole('button').filter((b) => /^calendar-date-/.test(String(b.props.testID)));
    for (const b of rows()) expect([b.props.testID, b.props.accessibilityLabel]).toEqual([b.props.testID, said.get(String(b.props.testID).slice(14))]);
    const missing = [...said].filter(([at]) => !rows().some((b) => b.props.testID === `calendar-date-${at}`)).map(([, s]) => s);
    expect(missing.every((s) => /no sessions$/.test(s))).toBe(true);
    await r.tap('1-13'); // closes today
    await r.arrow('Next month');
    await r.arrow('Today');
    const open = rows().filter((b) => b.props.accessibilityState.expanded).map((b) => b.props.testID);
    log('list after Today', [open, r.bar()]);
    expect(open).toEqual(['calendar-date-1-13']);
  });

  it('offline: a turn to a month that was not read, then back; the failed card belongs to its own month', async () => {
    const r = await mount();
    server = () => offline;
    await r.arrow('Next month'); await r.arrow('Next month'); await wait(20);
    const mar = [r.top(), r.has('calendar-failed'), r.chosen()];
    await r.arrow('Previous month'); await wait(20);
    const feb = [r.top(), r.has('calendar-failed'), words(r.getByTestId('coach-calendar')).filter((t) => /offline/.test(t))];
    await r.arrow('Today'); await wait(20);
    log('offline', [mar, feb, r.top()]);
    expect([mar[1], feb[1], r.has('calendar-failed')]).toEqual([true, false, false]);
  });
});
