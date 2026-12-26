/**
 * COACH-MONTH-M: the tab Month laid out by the phone's own engine (testSupport/phoneScreen.ts), whose places also answer
 * measureLayout and the scroll: seven days of 44 beside each other on the smallest phone, a grid that stays where it is
 * when the month turns, the day below in sight after a tap, and the list that takes the place of the grid for large text.
 */
import React from 'react';
import { Dimensions, ScrollView, View } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { CoachMonth } from '../../../../api/schedulingApi';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', role: 'coach', name: 'Sam Doe' }) }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  schedulingApi: { getCoachCalendar: jest.fn(), getCoachMonth: jest.fn(), listMySessions: jest.fn() },
}));

import { schedulingApi } from '../../../../api/schedulingApi';
import { LINK, NOW, asks, jan, one } from '../../../../testSupport/coachDay';
import { answer, monthOf, row } from '../../../../testSupport/coachMonth';
import { onPhone, type Part, type Placed as _P } from '../../../../testSupport/phoneScreen';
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

const drawn = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(drawn).join('')).replace(/\u00A0/g, ' ');
const right = (p: _P) => p.x + p.width;
const under = (p: _P) => p.y + p.height;
const styleOf = (p: _P) => Object.assign({}, ...[p.part.props.style].flat(9)) as { lineHeight?: number; paddingBottom?: number }; // of a head letter
const inside = (p: Part, who: Part | string): boolean => (p.children ?? []).some((c) => c === who || (typeof c !== 'string' && inside(c, who)));

/** The tab Month on a phone with `room` points between the bar and the tabs of the app. */
async function phone(width: number, room: number, fontScale: number) {
  const size = { width, height: room, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
  clients.push(client);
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
  const turn = async (at: 0 | 1 | 2, read = true) => {
    const bar = left!() as React.ReactElement<{ children: React.ReactElement<{ onPress: () => void }>[] }>;
    await act(async () => bar.props.children[at].props.onPress());
    if (read) await waitFor(() => expect(view.queryByLabelText('Loading your month')).toBeNull());
  };
  return { view, lay, id, tell, press, turn, setScroll, at: () => scroll };
}

void drawn; void right; void styleOf; void inside; void LONG;
const seen = (p: Awaited<ReturnType<typeof phone>>, day: string, room: number) => { const head = p.id(`calendar-date-${day}`); return [(head.part.props.accessibilityState as { expanded: boolean }).expanded, head.y - p.at() >= 0, under(head) - p.at() <= room + 0.5]; };
const full = (s: ReturnType<typeof row>) => ({ ...s, ...LINK, title: s.name, session_type: { name: s.name }, coach_id: 'coach-1' });
it.each([[390, 659, 2], [375, 543, 1.36], [320, 444, 3.1]] as const)('F1 at %i with room %i, text at %d: a day chosen late in the month is in sight when the tab opens again, and "Today" from it leads to today', async (width, room, scale) => {
  const p = await phone(width, room, scale);
  await p.press('calendar-date-1-28');
  await p.press('calendar-tab-week');
  await p.press('calendar-tab-month');
  expect(seen(p, '1-28', room)).toEqual([true, true, true]);
  await p.turn(2);
  await p.tell();
  expect(seen(p, '1-13', room)).toEqual([true, true, true]);
  expect(p.view.queryAllByTestId('calendar-month-day')).toHaveLength(1);
});
it('F2 at 100 percent the grid stands at its top after another tab, also with a day late in the month', async () => {
  const p = await phone(375, 543, 1);
  await p.press('calendar-date-1-28');
  await p.press('calendar-tab-week');
  await p.press('calendar-tab-month');
  expect(p.at()).toBe(0);
});
it('F3 a session that is gone: once the coach has scrolled away, a later read that puts a row above it does not take the page back', async () => {
  const days = [18, 19, 20, 21, 22].flatMap((day) => [8, 10, 13].map((hour) => row(`d-${day}-${hour}`, jan(`${day} ${hour}:00`), 45)));
  const without = days.filter((s) => s.id !== 'd-22-10').map(full);
  server = () => ({ sessions: days });
  let more: object[] = [];
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', stretches: [], full_days: [], sessions: +new Date(from) === +jan('18') ? [...without, ...more] : [] }) as never);
  const p = await phone(375, 543, 1);
  await p.press('calendar-date-1-22');
  await p.press('calendar-month-row-d-22-10');
  await act(async () => { await jest.advanceTimersByTimeAsync(10); });
  await p.tell();
  expect(p.id('calendar-row-d-22-10').part.props.accessibilityLabel).toMatch(/No longer at this time/);
  p.setScroll(0);
  more = [full(row('new', jan('18 15:00'), 45))];
  await act(async () => { await jest.advanceTimersByTimeAsync(61_000); });
  await waitFor(() => expect(p.view.queryAllByTestId('calendar-row-new')).toHaveLength(1));
  await act(async () => (p.id('calendar-row-d-22-10-whole').part.props.onLayout as () => void)()); // it stands lower now, so the phone tells it
  expect(p.at()).toBe(0);
});
