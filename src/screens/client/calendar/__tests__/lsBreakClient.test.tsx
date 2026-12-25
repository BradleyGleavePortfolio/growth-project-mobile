/**
 * COACH-SESSION-MOVE-M, point 5 (sheet 42, p8.png): a client whose coach moved a session reads on its page who moved it,
 * when it was, and what to do when the new time does not suit.
 */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { cleanup, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../../services/sentry', () => ({ captureError: jest.fn() }));
jest.mock('../../../../api/schedulingApi', () => ({
  ...jest.requireActual('../../../../api/schedulingApi'),
  resolveClientTimezone: () => 'America/New_York',
  schedulingApi: { listMyCoaches: jest.fn(), getSession: jest.fn(), cancelSession: jest.fn() },
}));
jest.mock('@react-navigation/native', () => ({ ...jest.requireActual('@react-navigation/native'), useNavigation: () => ({ navigate: jest.fn() }) }));

import { schedulingApi } from '../../../../api/schedulingApi';
import { colors } from '../../../../theme/tokens';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import CalendarSessionScreen from '../CalendarSessionScreenLs';

jest.setTimeout(120_000);
const api = schedulingApi as jest.Mocked<typeof schedulingApi>;
// Wednesday, January 13, 9:41 AM in Los Angeles; the client's phone stands in New York.
const NOW = new Date('2027-01-13T17:41:00.000Z');
const session = (over: object = {}) => ({
  id: 'sess-1', coach_id: 'coach-1', client_id: 'c', session_type_id: 'st-1', status: 'scheduled', title: 'Strength session',
  start_at: '2027-01-19T18:00:00.000Z', end_at: '2027-01-19T19:00:00.000Z', client_recap_md: null, video_url: null, cancellable: true, reschedulable: true,
  coach_name: 'Sam', moved_by_role: 'coach', moved_from_start_at: '2027-01-13T21:00:00.000Z', ...over,
});
const clients: QueryClient[] = [];
beforeEach(() => {
  jest.useFakeTimers({ now: NOW, advanceTimers: true });
  jest.clearAllMocks();
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: 'Sam', timezone: 'America/Los_Angeles' }] as never);
});
afterEach(async () => { await cleanup(); clients.splice(0).forEach((c) => c.clear()); jest.useRealTimers(); });

async function open(over: object = {}) {
  api.getSession.mockResolvedValue(session(over) as never);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  clients.push(qc);
  const Page = CalendarSessionScreen as unknown as React.ComponentType<Record<string, unknown>>;
  const r = await render(
    <QueryClientProvider client={qc}><Page navigation={{ setOptions: jest.fn(), navigate: jest.fn(), popTo: jest.fn() }} route={{ key: 'k', name: 'n', params: { sessionId: 'sess-1' } }} /></QueryClientProvider>,
  );
  await waitFor(() => r.getByTestId('calendar-session-status'));
  await waitFor(() => expect(api.listMyCoaches).toHaveBeenCalled());
  return r;
}
type Page = Awaited<ReturnType<typeof open>>;
const plain = (words: unknown) => String(words).replace(/\u202F/g, ' ');
/** Every line of the box, in order; null: there is no box. */
const box = (r: Page) => {
  const b = r.queryByTestId('calendar-moved');
  return b && within(b).getAllByText(/./).map((n) => plain(n.props.children));
};

it('5 the coach moved it: who, when it was in the client\u2019s own time, and what to do, over the head When', async () => {
  const r = await open();
  await waitFor(() => expect(box(r)).toEqual(['Sam moved this session', 'It was Wednesday, January 13 at 4:00 PM.', 'If the new time does not suit you, reschedule or message Sam.']));
  const all = r.getAllByText(/^(Sam moved this session|When|This session)$/).map((n) => n.props.children);
  expect(all).toEqual(['Sam moved this session', 'When', 'This session']);
  const face = (words: string | RegExp) => StyleSheet.flatten(r.getByText(words).props.style).fontFamily;
  expect([face('Sam moved this session'), face(/^It was/)]).toEqual(['Inter_600SemiBold', 'Inter_400Regular']); // the head of the box is bold
  for (const id of ['calendar-add-phone', 'calendar-reschedule', 'calendar-session-message', 'calendar-cancel']) expect(r.getByTestId(id)).toBeTruthy();
});

it.each([
  ['the coach\u2019s notice has begun', { cancellable: false, reschedulable: false, change_locked_at: '2027-01-12T18:00:00.000Z' }],
  ['the server lets it be cancelled, not moved', { reschedulable: false }],
  ['the call link is being prepared', { status: 'pending_provider', reschedulable: false }],
])('5 %s: the way to Reschedule is not on the page, so the box does not name it', async (_n, over) => {
  const r = await open(over);
  await waitFor(() => expect(box(r)?.[2]).toBe('If the new time does not suit you, message Sam.'));
  expect(r.queryByTestId('calendar-reschedule')).toBeNull();
});

it('5 a coach without a name is "Your coach"', async () => {
  api.listMyCoaches.mockResolvedValue([{ coach_id: 'coach-1', name: null, timezone: 'America/Los_Angeles' }] as never);
  expect(box(await open({ coach_name: 'sam@example.com' }))).toEqual(
    ['Your coach moved this session', 'It was Wednesday, January 13 at 4:00 PM.', 'If the new time does not suit you, reschedule or message your coach.']);
});

it.each([
  ['the client moved it', { moved_by_role: 'client' }],
  ['nobody moved it', { moved_by_role: null, moved_from_start_at: null }],
  ['the old time is not there', { moved_from_start_at: null }],
  ['the old time cannot be read', { moved_from_start_at: 'soon' }],
  ['an older server', { moved_by_role: undefined, moved_from_start_at: undefined }],
  ['it has begun', { start_at: '2027-01-13T17:40:00.000Z', end_at: '2027-01-13T18:40:00.000Z' }],
  ['it is over', { start_at: '2027-01-12T18:00:00.000Z', end_at: '2027-01-12T19:00:00.000Z' }],
  ...['canceled', 'declined', 'expired', 'completed', 'no_show'].map((status) => [status, { status }] as [string, object]),
])('5 no box: %s', async (_n, over) => {
  expect(box(await open(over))).toBeNull();
});

it('5 the box goes once the session begins while the page stands open', async () => {
  const r = await open({ start_at: '2027-01-13T17:42:00.000Z', end_at: '2027-01-13T18:42:00.000Z' });
  await waitFor(() => expect(box(r)).not.toBeNull());
  await jest.advanceTimersByTimeAsync(61_000);
  await waitFor(() => expect(box(r)).toBeNull());
});

it.each([[320, 1.3], [320, 2], [375, 1], [390, 2]])('5 %i wide, text at %d: the box is whole, and its words are dark on cream', async (width, fontScale) => {
  const size = { width, height: 844, scale: 3, fontScale };
  Dimensions.set({ window: size, screen: size });
  const r = await open({ coach_name: 'Maximiliana Featherstonehaugh' });
  await waitFor(() => expect(box(r)).not.toBeNull());
  const placed = onPhone([r.toJSON() as unknown as Part], size);
  const card = placed.find((p) => p.part.props.testID === 'calendar-moved')!;
  const inside = placed.filter((p) => p.part.type === 'Text' && p.y >= card.y && p.y + p.height <= card.y + card.height + 0.5 && p.x >= card.x);
  expect(inside.length).toBeGreaterThanOrEqual(3);
  for (const t of inside) expect([t.x >= card.x, t.x + t.width <= card.x + card.width, t.height > 0]).toEqual([true, true, true]);
  expect(JSON.stringify(inside.map((t) => t.part.props.style))).toContain(colors.graphite);
});
