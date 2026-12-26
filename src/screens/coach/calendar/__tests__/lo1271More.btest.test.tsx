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
  it('LINK: a session booked since the week was read, pressed 40 s later: the week has its link, the box has not', async () => {
    const fresh = { ...one('New', 'Check-in call', '20 9:00', '20 10:00', LINK), reschedulable: true };
    let booked = false;
    api.getCoachCalendar.mockImplementation(async (from, to) => {
      if (booked) await new Promise((ok) => setTimeout(ok, 800));
      return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: booked && +new Date(from) === +jan('18') ? [fresh] : [] };
    });
    server = (from) => ({ days_off: [], sessions: booked && +from === +new Date(2026, 11, 28) ? [row('new', jan('20 9:00'), 60, { client_name: 'New Client', name: 'Check-in call', meeting_link_status: 'ready' })] : [] });
    const r = await mount('week');
    await r.arrow('Next week'); await r.arrow('This week');
    await wait(40_000);
    booked = true;
    await r.open('month'); await wait(1000);
    await r.tap('1-20');
    await fireEvent.press(r.getByTestId('calendar-month-row-new'));
    await wait(5000);
    const seen = [r.top(), r.getByTestId('coach-call-link-new').props.value, r.has('coach-move-session-new'), r.queryByTestId('calendar-row-new') !== null];
    await fireEvent.press(r.getByTestId('coach-save-link-new')); await wait(10);
    log('LINK', [seen, words(r.getByTestId('coach-calendar')).slice(-8)]);
    expect(seen[1]).toBe(LINK.video_url);
  });
  it('MOVE: a client asks to MOVE a session: what the month says and what the week says', async () => {
    const wk = [one('Nina Ortiz', 'Form review', '14 9:00', '14 10:00', { ...asks('14 8:00'), moved_by_role: 'client', moved_from_start_at: jan('12 9:00').toISOString() })];
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: wk }));
    server = () => ({ days_off: [], sessions: [row('nina', jan('14 9:00'), 60, { client_name: 'Nina Ortiz', name: 'Form review', status: 'requested', meeting_link_status: 'awaiting_approval' })] });
    const r = await mount('week'); await wait(2000);
    const week = words(r.getByTestId('coach-calendar')).filter((w) => /asks|wants|move/i.test(w));
    await r.open('month'); await r.tap('1-14');
    log('MOVE', [week, ROW(r), r.top()]);
  });
});
