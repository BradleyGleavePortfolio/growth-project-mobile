/**
 * LS lens, round 1 of growth-project-mobile#1271, made from b67fb0c7. The frame of the page is the one of monthPage.test.tsx.
 * B1: LS1 and LS2 are red at that head, LS1b is green and stays so. C1 and C2: LS14 and LS12, red as well.
 */
import React from 'react';
import { Dimensions, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachMonth, CoachingSession } from '../../../../api/schedulingApi';

jest.mock('../../../../hooks/useCoachMonth', () => jest.requireActual('../../../../hooks/useCoachMonthLs2C1'));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), getCoachMonth: jest.fn(), listMySessions: jest.fn(), cancelSession: jest.fn(), completeSession: jest.fn(), getOpenSlots: jest.fn(), rescheduleSession: jest.fn(), getAvailability: jest.fn(), listSessionTypes: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { LINK, NOW, jan, one, weekOf } from '../../../../testSupport/coachDay';
import { createIdentityPersistence } from '../../../../services/queryClient';
import { leaveCache } from '../../../../testSupport/leftCache';
import { gridOf } from '../calendarMonth';
import { dayAt } from '../calendarWeek';
import { answer, monthOf, row } from '../../../../testSupport/coachMonth';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
type Month = Partial<CoachMonth>;
let server: (from: Date, to: Date) => Month | Error | Promise<Month>;
let clients: QueryClient[] = [];
const offline = Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
const refused = (status: number) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data: {} } });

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

const calendar = (sessions: (from: Date) => CoachingSession[]) => api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: sessions(new Date(from)) }));
const slim = (s: CoachingSession, over = {}) => row(s.id, new Date(s.start_at), (+new Date(s.end_at) - +new Date(s.start_at)) / 60_000, { client_id: s.client_id, client_name: s.client_name, status: s.status, name: s.title, meeting_link_status: s.meeting_link_status, ...over });
const press = async (r: Awaited<ReturnType<typeof mount>>, id: string) => { await fireEvent.press(r.getByTestId(id)); await wait(10); };

describe('B1: a press on a session of the month', () => {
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
    await press(r, 'calendar-month-row-jan-20-0');
    expect([r.has('calendar-open'), words(r.getByTestId('coach-calendar')).filter((t) => /No longer|No sessions/.test(t))]).toEqual([false, ['No longer at this time.']]);
  });
});

describe('C1, C2', () => {
  it('LS12 Month was left open and the coach is on another page of the app for ten minutes: the month is not asked for', async () => {
    const r = await mount();
    await r.say('blur');
    const [months, weeks] = [reads().length, api.getCoachCalendar.mock.calls.length];
    await wait(600_000);
    expect({ months: reads().length - months, weeks: api.getCoachCalendar.mock.calls.length - weeks }).toEqual({ months: 0, weeks: 10 });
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
