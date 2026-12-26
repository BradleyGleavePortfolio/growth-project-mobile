/**
 * Review of COACH-MONTH-M, LO lens, round 1: a press on a session of the month that is over (done or missed) leads to its week,
 * but the week stands at its top and the row pressed is up to three screens further down, with nothing that points to it. The order's
 * point 7 asks for the row in sight. The phone's own layout engine (testSupport/phoneScreen.ts) lays the page out.
 */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachMonth } from '../../../../api/schedulingApi';

jest.mock('../WeekPage', () => jest.requireActual('../WeekPageLs2A1'));
jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), getCoachMonth: jest.fn(), listMySessions: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { NOW, LINK, asks, jan, one } from '../../../../testSupport/coachDay';
import { answer, monthOf, row } from '../../../../testSupport/coachMonth';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import CoachBookingInboxScreen from '../../CoachBookingInboxScreen';

jest.setTimeout(300_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
const LONG = 'Maximiliana-Alexandrina-Wilhelmina-Konst';
let clients: QueryClient[] = [];
let server: () => Partial<CoachMonth> | Error | Promise<never>;
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  server = () => ({});
  api.getCoachMonth.mockImplementation(async (from, to) => {
    const got = await server();
    if (got instanceof Error) throw got;
    return answer({ from, to, ...monthOf(new Date(from), new Date(to)), ...got });
  });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', sessions: [], stretches: [], full_days: [] }) as never);
  api.listMySessions.mockImplementation(async (_n, o) => (o?.status?.includes('requested') ? Array.from({ length: 50 }, (_, i) => one(`R${i}`, 'Call', '14 10:00', '14 11:00', asks('14 9:00'))) : []));
});
afterEach(async () => { await cleanup(); for (const c of clients) c.clear(); clients = []; jest.restoreAllMocks(); jest.useRealTimers(); });


/** The tab Month on a phone with `room` points between the bar and the tabs of the app. */
async function phone(width: number, room: number, fontScale: number, warm?: (r: QueryClient) => void) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
  clients.push(client);
  warm?.(client);
  let scroll = 0;
  let left: (() => React.ReactNode) | undefined;
  const navigation = { addListener: () => () => undefined, getState: () => ({ routes: [{ name: 'CoachBookingInbox' }] }), setOptions: (o: { headerLeft?: () => React.ReactNode }) => { left = o.headerLeft; } };
  const view = await render(<QueryClientProvider client={client}><CoachBookingInboxScreen navigation={navigation} /></QueryClientProvider>);
  const lay = () => onPhone([view.toJSON() as unknown as Part], size);
  const id = (testID: string, parts = lay()) => parts.find((p) => p.part.props.testID === testID)!;
  const setScroll = (y: number) => {
    const parts = lay(); const list = id('coach-calendar', parts);
    scroll = Math.max(0, Math.min(y, parts[parts.indexOf(list) + 1].height - room));
    (list.part.props.onScroll as (e: object) => void)({ nativeEvent: { contentOffset: { x: 0, y: scroll } } });
  };
  jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(((o: { y: number }) => setScroll(o.y)) as never);
  type Own = { props: { testID?: string; onLayout?: unknown } };
  jest.spyOn(View.prototype, 'measureLayout').mockImplementation(function measure(this: Own, to: Own, done: (...at: number[]) => void) {
    const [a, b] = [this, to].map((v) => lay().find((p) => (v.props.testID ? p.part.props.testID === v.props.testID : p.part.type === 'View' && !!v.props.onLayout && p.part.props.onLayout === v.props.onLayout))!);
    done(a.x - b.x, a.y - b.y, a.width, a.height);
  } as never);
  /** What the phone tells after it has laid out: how high the page is and where its body begins. */
  const tell = () => act(async () => {
    const parts = lay();
    parts.forEach((p) => {
      const up = parts.find((q) => (q.part.children ?? []).includes(p.part));
      (p.part.props.onLayout as ((e: object) => void) | undefined)?.({ nativeEvent: { layout: { x: p.x - (up?.x ?? 0), y: p.y - (up?.y ?? 0), width: p.width, height: p.height } } });
    });
  });
  await waitFor(() => expect(view.getByTestId('calendar-tab-requests').props.accessibilityLabel).toBe('Requests 50+'));
  await tell();
  await fireEvent.press(view.getByTestId('calendar-tab-month'));
  await waitFor(() => expect(view.queryByLabelText('Loading your month')).toBeNull());
  await tell();
  const press = async (testID: string) => { await fireEvent.press(view.getByTestId(testID)); await tell(); };
  /** An arrow of the bar, which the navigator draws. */
  const turn = async (at: 0 | 1, read = true) => {
    const bar = left!() as React.ReactElement<{ children: React.ReactElement<{ onPress: () => void }>[] }>;
    await act(async () => bar.props.children[at].props.onPress());
    if (read) await waitFor(() => expect(view.queryByLabelText('Loading your month')).toBeNull());
  };
  return { view, lay, id, tell, press, turn, setScroll, at: () => scroll };
}
/** A coach with four sessions a day, five days a week, over all of December and January; the week and the month say the same. */
const busy = (from: Date, to: Date) => {
  const out: ReturnType<typeof row>[] = [];
  for (let d = new Date(from.getFullYear(), from.getMonth(), from.getDate()); d < to; d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1)) {
    if (d.getDay() % 6 === 0) continue;
    [8, 10, 13, 16].forEach((h, n) => {
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h);
      out.push(row(`s-${d.getMonth() + 1}-${d.getDate()}-${n}`, start, 45, { client_name: `Client${n} Foo`, client_id: `c${n}`, status: +start + 45 * 60_000 > +NOW ? 'scheduled' : 'completed' }));
    });
  }
  return out;
};
const full = (s: ReturnType<typeof row>) => ({ ...s, ...LINK, title: s.name, session_type: { name: s.name }, coach_id: 'coach-1' });

describe('LO round 1: a press on a session of the month lands on that session in its week', () => {
  beforeEach(() => {
    server = () => ({});
    api.getCoachMonth.mockImplementation(async (from, to) => answer({ from, to, sessions: busy(new Date(from), new Date(to)) }));
    api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', stretches: [], full_days: [], sessions: busy(new Date(from), new Date(to)).map(full) }) as never);
  });
  it.each([
    ['one to come, Friday next week (this holds)', '1-22', 's-1-22-3', 0],
    ['one that was, on Friday of last week', '1-8', 's-1-8-3', 0],
    ['one that was, on Tuesday of last week', '1-5', 's-1-5-3', 0],
    ['one that was, on a Friday of December', '12-18', 's-12-18-2', -1],
  ] as const)('%s', async (_n, day, id, turnBy) => {
    for (const [width, room] of [[390, 659], [375, 543]] as const) {
      const p = await phone(width, room, 1);
      if (turnBy) { await p.turn(0); await p.tell(); }
      await p.press(`calendar-date-${day}`);
      await p.press(`calendar-month-row-${id}`);
      await act(async () => { await jest.advanceTimersByTimeAsync(1000); });
      await p.tell(); await p.tell();
      const row = p.id(`calendar-row-${id}`);
      const top = Math.round(row.y - p.at());
      expect({ width, room, top, seen: top >= 0 && top + row.height <= room + 0.5 }).toEqual({ width, room, top: expect.any(Number), seen: true });
      await cleanup();
    }
  });
});
