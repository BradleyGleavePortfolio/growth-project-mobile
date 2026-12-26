/** LS lens, round 1 of growth-project-mobile#1271: what is in sight on the phone's own engine. The frame is the one of monthOnPhone.test.tsx. */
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

const drawn = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(drawn).join('')).replace(/\u00A0/g, ' ');
const right = (p: Placed) => p.x + p.width;
const under = (p: Placed) => p.y + p.height;
const styleOf = (p: Placed) => Object.assign({}, ...[p.part.props.style].flat(9)) as { lineHeight?: number; paddingBottom?: number }; // of a head letter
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
  const turn = async (at: 0 | 1, read = true) => {
    const bar = left!() as React.ReactElement<{ children: React.ReactElement<{ onPress: () => void }>[] }>;
    await act(async () => bar.props.children[at].props.onPress());
    if (read) await waitFor(() => expect(view.queryByLabelText('Loading your month')).toBeNull());
  };
  return { view, lay, id, tell, press, turn, setScroll, at: () => scroll };
}
/** Every word of `box` stands whole on its lines, inside the page. */
function whole(parts: Placed[], box: Placed, width: number, scale: number) {
  for (const text of parts.filter((p) => p.part.type === 'Text' && inside(box.part, p.part) && /[a-z0-9]/i.test(drawn(p.part)))) { // not the sign of an arrow
    const said = drawn(text.part);
    const cap = Math.min(scale, Number(text.part.props.maxFontSizeMultiplier ?? Infinity));
    expect([said, text.x >= 0, right(text) <= width + 0.5, text.height >= styleOf(text).lineHeight! * cap - 0.5]).toEqual([said, true, true, true]);
    const longest = said.split(/[\s\n]/).reduce((a, b) => (b.length > a.length ? b : a), '');
    const [word] = onPhone([{ ...text.part, props: { ...text.part.props, style: [text.part.props.style, { flex: 0 }] }, children: [longest] }], { width: Math.ceil(text.width), height: 700, fontScale: scale }).filter((p) => p.part.type === 'Text');
    if (!longest.startsWith('Maximiliana')) expect([longest, word.height - (styleOf(text).paddingBottom ?? 0) <= styleOf(text).lineHeight! * cap + 0.5]).toEqual([longest, true]); // no word breaks by letters
  }
}


/** A week of the coach with 45 clients: 24 sessions, five or so a day, in the shape of both answers. */
const busy = (monday: number, status: 'completed' | 'scheduled') => Array.from({ length: 24 }, (_, i) => ({ ...one(`C${monday}x${i} Doe`, 'Strength session', `${monday + Math.floor(i / 5)} ${8 + (i % 5) * 2}:00`, `${monday + Math.floor(i / 5)} ${9 + (i % 5) * 2}:00`, { ...LINK, status }) }));
const slim = (s: ReturnType<typeof one>) => row(s.id, new Date(s.start_at), 60, { client_id: s.client_id, client_name: s.client_name, status: s.status, name: s.title });
const SIZES = [[390, 659, 1], [375, 543, 1], [375, 543, 1.3]] as const;
it.each(SIZES)('LS20 %i with room %i, text at %d: a session to come on Friday of a full week, pressed in the month: its row stands open and in sight', async (width, room, scale) => {
  const week = busy(18, 'scheduled');
  server = () => ({ sessions: week.map(slim) });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', sessions: +new Date(from) === +jan('18') ? week : [], stretches: [], full_days: [] }) as never);
  const p = await phone(width, room, scale);
  await p.press('calendar-date-1-22');
  await p.press('calendar-month-row-c18x22');
  await waitFor(() => expect(p.view.getByTestId('calendar-row-c18x22')).toBeTruthy());
  await p.tell(); await p.tell();
  const at = p.id('calendar-row-c18x22');
  expect([at.part.props.accessibilityState, at.y - p.at() >= 0, at.y + at.height - p.at() <= room]).toEqual([{ expanded: true }, true, true]);
});
it.each(SIZES)('LS21 %i with room %i, text at %d: a session of last Friday that is done, pressed in the month: its row is in sight', async (width, room, scale) => {
  const week = busy(4, 'completed');
  server = () => ({ sessions: week.map(slim) });
  api.getCoachCalendar.mockImplementation(async (from, to) => ({ from, to, timezone: 'UTC', sessions: +new Date(from) === +jan('4') ? week : [], stretches: [], full_days: [] }) as never);
  const p = await phone(width, room, scale);
  await p.press('calendar-date-1-8');
  await p.press('calendar-month-row-c4x22');
  await waitFor(() => expect(p.view.getByTestId('calendar-row-c4x22')).toBeTruthy());
  await p.tell(); await p.tell();
  const at = p.id('calendar-row-c4x22');
  expect({ top: at.y - p.at(), inSight: at.y - p.at() >= 0 && at.y + at.height - p.at() <= room }).toEqual({ top: expect.any(Number), inSight: true });
});
it.each(SIZES)('LS22 %i with room %i, text at %d: no signal and a saved month: that it is old stands in sight as the tab opens', async (width, room, scale) => {
  const p = await phone(width, room, scale);
  server = () => Object.assign(new Error('Network Error'), { isAxiosError: true, code: 'ERR_NETWORK' });
  await act(async () => { await (p.id('coach-calendar').part.props.refreshControl as { props: { onRefresh: () => void } } | undefined)?.props.onRefresh(); }).catch(() => undefined);
  await p.press('calendar-tab-week'); p.setScroll(0);
  await act(async () => { await clients[clients.length - 1].invalidateQueries({ queryKey: ['scheduling', 'sessions'] }); });
  await p.press('calendar-tab-month');
  await waitFor(() => expect(p.lay().some((q) => q.part.type === 'Text' && /offline/.test(drawn(q.part)))).toBe(true));
  await p.tell();
  const line = p.lay().find((q) => q.part.type === 'Text' && /offline/.test(drawn(q.part)))!;
  expect({ bottom: under(line) - p.at(), inSight: under(line) - p.at() <= room }).toEqual({ bottom: expect.any(Number), inSight: true });
});
it.each([[320, 1.3], [375, 1], [390, 2]])('LS23 %i wide, text at %d: 100 sessions and 12 requests on one day stand whole', async (width, scale) => {
  server = () => ({ sessions: [...Array.from({ length: 100 }, (_, i) => row(`h${i}`, jan(`14 ${6 + Math.floor(i / 6)}:${(i % 6) * 10}`), 10)), ...Array.from({ length: 12 }, (_, i) => row(`q${i}`, jan(`14 5:${i * 5}`), 5, { status: 'requested' as const }))] });
  const { lay, id, press } = await phone(width, 700, scale);
  const parts = lay();
  whole(parts, id(scale > 1.3 ? 'calendar-month-list' : 'calendar-month', parts), width, scale);
  if (scale <= 1.3) { const d = id('calendar-date-1-14', parts); for (const q of parts.filter((x) => inside(d.part, x.part) && ['Text', 'View'].includes(x.part.type))) expect([q.x >= d.x - 0.5, right(q) <= right(d) + 0.5]).toEqual([true, true]); }
  await press('calendar-date-1-14');
  expect(id('calendar-date-1-14').part.props.accessibilityLabel).toBe('Thursday, January 14, 100 sessions, 12 requests');
});
