/** Review of COACH-MONTH-M, LO lens, round 2: how often the month and the week are read, and a half typed link on the tab Week. */
import React from 'react';
import { Dimensions, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachMonth, CoachingSession } from '../../../../api/schedulingApi';

(globalThis as { LO_MAIN?: boolean }).LO_MAIN = true;
jest.mock('../WeekPage', () => jest.requireActual('../WeekPageMain'));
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


const lists = () => api.listMySessions.mock.calls.length;
const weeks = () => api.getCoachCalendar.mock.calls.length;
const now3 = () => ({ month: reads().length, week: weeks(), lists: lists() });
type Count = ReturnType<typeof now3>;
const less = (a: Count, b: Count) => ({ month: a.month - b.month, week: a.week - b.week, lists: a.lists - b.lists });
const log: Record<string, unknown> = {};
const MAIN = process.env.LO_MAIN === '1' || (globalThis as { LO_MAIN?: boolean }).LO_MAIN;
afterAll(() => { process.stdout.write(`LO2COUNT ${MAIN ? 'main' : 'head'} ${JSON.stringify(log)}\n`); });
const during = async (name: string, what: () => Promise<unknown>) => { const was = now3(); await what(); log[name] = less(now3(), was); return log[name] as Count; };

describe('how often', () => {
  it('C1 the tab Week alone: five minutes, another page for ten, back', async () => {
    const r = await mount('week');
    await wait(1000);
    await during('week: five minutes', () => wait(300_000));
    await during('week: another page ten minutes', async () => { await r.say('blur'); await wait(600_000); });
    await during('week: back', async () => { await r.say('focus'); await wait(1000); });
    expect(reads()).toEqual([]);
  });
  if (!MAIN) {
    it('C2 the tab Month: opening, ten seconds away and back, ten minutes on another tab and back, another page for ten minutes, the background', async () => {
      const { AppState } = jest.requireActual('react-native');
      const r = await mount('week');
      await wait(1000);
      const got = [
        await during('month: opening', async () => { await r.open('month'); await wait(1000); }),
        await during('month: ten seconds on Week and back', async () => { await r.open('week'); await wait(10_000); await r.open('month'); await wait(1000); }),
        await during('month: five minutes standing', () => wait(300_000)),
        await during('month: ten minutes on Week', async () => { await r.open('week'); await wait(600_000); }),
        await during('month: back from Week', async () => { await r.open('month'); await wait(1000); }),
        await during('month: another page ten minutes', async () => { await r.say('blur'); await wait(600_000); }),
        await during('month: back from it', async () => { await r.say('focus'); await wait(1000); }),
        await during('month: another page ten seconds', async () => { await r.say('blur'); await wait(10_000); }),
        await during('month: back from it soon', async () => { await r.say('focus'); await wait(1000); }),
        await during('month: ten minutes asleep and awake', async () => {
          jest.setSystemTime(Date.now() + 600_000);
          for (const [event, on] of (AppState.addEventListener as jest.Mock).mock?.calls ?? []) if (event === 'change') await act(async () => on('active'));
          await wait(61_000);
        }),
      ].map((c) => c.month);
      expect(got[5]).toBe(0);
      expect(got[3]).toBe(0);
      expect(got[1]).toBe(0);
      expect(got[8]).toBeLessThanOrEqual(3);
    });
    it('C3 a press reads its week once more, whether it is in hand or not', async () => {
      const r = await mount();
      await r.tap('1-20');
      const first = await during('press: week not in hand', () => press(r, 'calendar-month-row-jan-20-1'));
      await r.open('month');
      const again = await during('press: week in hand', () => press(r, 'calendar-month-row-jan-20-1'));
      expect([first.week, again.week, first.month, again.month]).toEqual([1, 1, 0, 0]);
    });
  }
});

describe('a half typed link in a row opened on Week', () => {
  const zoe = one('Zoe Ray', 'Check-in call', '15 11:00', '15 11:30', LINK);
  it.each([
    ['the same week again', [zoe]], ['another link on the server', [{ ...zoe, video_url: 'https://meet.example.com/other' }]], ['ten more sessions before it', [...Array.from({ length: 10 }, (_, i) => one(`N${i} X`, 'Call', `14 ${8 + i}:00`, `14 ${8 + i}:20`, LINK)), zoe]],
    ['it is gone', []], ['it is moved to the day after', [{ ...zoe, start_at: jan('16 11:00').toISOString(), end_at: jan('16 11:30').toISOString() }]],
  ] as [string, CoachingSession[]][])('C4 a read behind it brings: %s', async (_n, next) => {
    let now: CoachingSession[] = [zoe];
    calendar((from) => (+from === +jan('11') ? now : []));
    const r = await mount('week');
    await press(r, 'calendar-row-zoe');
    await fireEvent.changeText(r.getByTestId('coach-call-link-zoe'), 'https://half');
    now = next;
    await wait(61_000);
    expect([weeks() > 1, r.getByTestId('coach-call-link-zoe').props.value]).toEqual([true, 'https://half']);
    await r.say('blur'); await wait(1000); await r.say('focus'); await wait(1000);
    expect(r.getByTestId('coach-call-link-zoe').props.value).toBe('https://half');
  });
  if (!MAIN) {
    it('C5 the same row opened from the month with its week in hand: typed before the read behind it is answered, it stays', async () => {
      let hold: Promise<void> | null = null;
      let go: () => void = () => undefined;
      api.getCoachCalendar.mockImplementation(async (from, to) => { if (hold) await hold; return { from, to, timezone: 'UTC', generated_at: from, min_notice_minutes: 5, booking_window_days: 120, stretches: [], full_days: [], sessions: +new Date(from) === +jan('11') ? [zoe] : [] }; });
      server = (from, to) => { const m = monthOf(from, to); return { ...m, sessions: [...m.sessions, slim(zoe)] }; };
      const r = await mount(); await r.tap('1-15');
      hold = new Promise((ok) => { go = ok; });
      await press(r, 'calendar-month-row-zoe');
      await fireEvent.changeText(r.getByTestId('coach-call-link-zoe'), 'https://half');
      hold = null; await act(async () => go()); await wait(1000);
      expect(r.getByTestId('coach-call-link-zoe').props.value).toBe('https://half');
    });
  }
});
