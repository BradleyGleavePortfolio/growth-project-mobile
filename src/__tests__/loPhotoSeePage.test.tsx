/**
 * LO attack on growth-project-mobile#1245, the client's chat. The server below answers as the real one does: a photo's link is another one at
 * every read and is good for 900 s; the newest `limit` rows, or those strictly before a time; a deleted row has no card.
 */
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import api from '../services/api';

jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
const mockPhone = new Map<string, string>(); // what the phone keeps for the next start
jest.mock('../storage/mmkv', () => {
  const store = { getString: (k: string) => mockPhone.get(k), getStringAsync: async () => undefined, set: async (k: string, v: string) => { mockPhone.set(k, v); }, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
const mockRead = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: { list: (ask: unknown) => mockRead(ask), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  profileApi: { get: async () => ({ data: {} }) },
}));
const mockPing: { arrives: () => void } = { arrives: () => undefined };
jest.mock('../services/realtime', () => ({ subscribeToMessages: (_id: string, heard: () => void) => { mockPing.arrives = heard; return () => undefined; } }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
const mockUser = { id: 'client-1' };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ ...mockUser }) }));
jest.mock('../lib/userCache', () => ({ ...jest.requireActual('../lib/userCache'), readUserCacheSync: () => ({ ...mockUser }) }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
const mockTrack = jest.fn();
jest.mock('../lib/analytics', () => ({ track: (...a: unknown[]) => mockTrack(...a) }));
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useRoute: () => ({ key: 'messages', name: 'Messages', params: undefined }),
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), setParams: jest.fn(), isFocused: () => true, getParent: () => ({ navigate: jest.fn() }) }),
  useFocusEffect: (cb: () => void | (() => void)) => jest.requireActual('react').useEffect(() => cb(), [cb]),
}));

import MessagesScreen, { cacheKeyFor } from '../screens/client/MessagesScreen';
import { featureFlags } from '../config/featureFlags';
import { queryClient } from '../services/queryClient';

type Row = { id: string; created_at: string; sender_id: string; body: string; photos?: number; deleted?: boolean; words?: boolean };
type Ask = { before?: string; limit: number };
const START = Date.parse('2026-12-24T18:00:00.000Z');
let server: Row[] = [];
let reads = 0;
let answers: 'yes' | 'no signal' | 'closed' = 'yes';
const say = (i: number, o: Partial<Row> = {}): Row => ({ id: `m${i}`, sender_id: 'coach-9', body: `number ${i}`, created_at: new Date(START - (500 - i) * 60_000).toISOString(), ...o });
const photo = (i: number, photos = 1, o: Partial<Row> = {}) => say(i, { photos, words: true, ...o });
const wire = ({ photos, words, ...m }: Row) => ({
  coach_id: 'coach-9', client_id: 'client-1', read_at: null, ...m, body: m.deleted ? '' : m.body,
  card: photos && !m.deleted ? { card_type: 'photo', ref_id: null, snapshot: {
    photos: Array.from({ length: photos }, (_x, i) => ({ url: `https://files.example.com/${m.id}-${i}?token=${reads}`, width: 1536, height: 2048 })),
    expires_at: new Date(Date.now() + 900_000).toISOString(), words } } : null,
});
const asks = () => mockRead.mock.calls.map(([ask]) => ask as Ask).filter((a) => a.limit === 1);
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
type U = Awaited<ReturnType<typeof render>>;
/** Which read the picture on the page comes from; null: no picture, the image sign. */
const from = (u: U, id: string, i = 0) => {
  const picture = u.queryByTestId(`chat-photo-image-${id}-${i}`);
  return picture && Number(String(picture.props.source.uri).split('token=')[1]);
};
const parts = (u: U, id = /^chat-photo/) => u.queryAllByTestId(id).length;
const fails = (u: U, id: string, i = 0) => fireEvent(u.getByTestId(`chat-photo-image-${id}-${i}`), 'error', { nativeEvent: { error: 'gone' } });
const open = async (...rows: Row[]) => {
  server = rows;
  const u = await render(<MessagesScreen />);
  await tick(100);
  return u;
};
const os = Platform.OS;
const inboxRow = {
  thread_id: 't', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1', last_message: null, counterpart: { user_id: 'coach-9', display_name: 'Coach Nine' }, unread_count: 0,
  muted: false, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: '2026-12-24T18:00:00.000Z',
};

beforeEach(() => {
  jest.useFakeTimers({ now: START, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.clearAllMocks();
  jest.replaceProperty(featureFlags, 'c3StyleB', true);
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  mockPhone.clear();
  queryClient.clear(); // every test starts at the same hour: an answer of the one before would be from the future
  mockUser.id = 'client-1';
  [reads, answers] = [0, 'yes'];
  mockRead.mockImplementation(async ({ before, limit }: Ask) => {
    if (answers === 'no signal') throw Object.assign(new Error('Network Error'), { isAxiosError: true });
    if (answers === 'closed') return { data: { messages: [] }, headers: { 'x-conversation-closed': 'blocked_by_them' } };
    reads += 1;
    return { data: { messages: server.filter((m) => !before || m.created_at < before).slice(-limit).map(wire) } };
  });
  (api.get as jest.Mock).mockImplementation(async (url: string) => ({ data: { items: url === '/messages/inbox' ? [inboxRow] : [], next_cursor: null, total_unread: 0 } }));
  (api.post as jest.Mock).mockResolvedValue({ data: {} });
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }); });


const show = (o: unknown) => process.stdout.write(`LOSEE ${JSON.stringify(o)}\n`);
const fullFails = (u: U, i: number) => fireEvent(u.getByTestId(`chat-photo-full-${i}`), 'error', { nativeEvent: { error: 'offline' } });

it('LO-A a photo that stands on the page stays there when its full size does not load (no signal in the gym)', async () => {
  const u = await open(photo(1, 3), say(2));
  answers = 'no signal';
  await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
  await fullFails(u, 1);
  await tick(10);
  show({ a: 'full failed, three small ones', small: [0, 1, 2].map((i) => from(u, 'm1', i)) });
  await fireEvent.press(u.getByLabelText('Close photo'));
  await tick(5 * 60_000);
  show({ a: 'five minutes later, still no signal', small: [0, 1, 2].map((i) => from(u, 'm1', i)) });
  expect([0, 1, 2].map((i) => from(u, 'm1', i))).toEqual([1, null, 1]); // FINDING: the small one goes too
});

it('LO-B the open photo keeps its page while a new link comes at minute 14', async () => {
  const u = await open(photo(1, 3));
  await fireEvent.press(u.getByTestId('chat-photo-m1-2'));
  const pages = () => u.getByTestId('chat-photo-pages').props.contentOffset;
  const was = pages();
  await tick(14.5 * 60_000);
  show({ b: [was, pages(), !!u.getByText('3 of 3'), u.getByTestId('chat-photo-full-2').props.source.uri] });
  expect([pages(), !!u.getByText('3 of 3')]).toEqual([was, true]);
});

it('LO-C requests: 20 photo rows, 10 pings and 10 minutes ask only the reads of the page', async () => {
  const u = await open(...Array.from({ length: 20 }, (_x, i) => photo(i + 1, 3)));
  for (let i = 0; i < 10; i += 1) await act(async () => mockPing.arrives());
  await tick(10 * 60_000);
  show({ c: { reads, own: asks().length, link: from(u, 'm1') } });
  expect([asks().length, from(u, 'm1')]).toEqual([0, 1]);
});

it('LO-D an older page after 16 minutes, three photos failing one after the other: one request, all three come', async () => {
  const u = await open(photo(0, 3), ...Array.from({ length: 100 }, (_x, i) => say(i + 1)));
  await fireEvent.press(u.getByText('Load older'));
  await tick(100);
  await tick(16 * 60_000);
  const answer = mockRead.getMockImplementation() as (a: Ask) => Promise<unknown>;
  mockRead.mockImplementation(async (a: Ask) => { await new Promise((ok) => { setTimeout(ok, 300); }); return answer(a); }); // a real answer takes a while
  await fails(u, 'm0', 0); await fails(u, 'm0', 1); await fails(u, 'm0', 2);
  await tick(500);
  show({ d: { own: asks().length, links: [0, 1, 2].map((i) => from(u, 'm0', i)) } });
  expect(asks()).toHaveLength(1);
  expect([0, 1, 2].map((i) => from(u, 'm0', i))).not.toContain(null);
});

it('LO-E a pin, an edit and an unpin leave the photos and their links', async () => {
  const u = await open(photo(1, 2, { body: 'old words' }));
  server = [{ ...photo(1, 2, { body: 'new words' }), edited_at: new Date().toISOString(), pinned_at: new Date().toISOString() } as Row];
  await act(async () => mockPing.arrives());
  await tick(100);
  show({ e: [from(u, 'm1', 0), from(u, 'm1', 1), !!u.queryByText('new words'), !!u.queryByText(/Pinned/)] });
  expect([from(u, 'm1', 0), from(u, 'm1', 1), !!u.queryByText('new words')]).toEqual([1, 1, true]);
});

it('LO-F a phone whose clock is 20 minutes ahead: how often the picture changes its link', async () => {
  const u = await open(photo(1));
  const early = mockRead.getMockImplementation() as (a: Ask) => Promise<{ data: { messages: { card: { snapshot: { expires_at: string } } | null }[] } }>;
  mockRead.mockImplementation(async (a: Ask) => { const r = await early(a); r.data.messages.forEach((m) => { if (m.card) m.card.snapshot.expires_at = new Date(Date.now() - 300_000).toISOString(); }); return r; });
  await tick(15 * 60_000);
  const seen = [from(u, 'm1')];
  for (let i = 0; i < 4; i += 1) { await tick(60_000); seen.push(from(u, 'm1')); }
  show({ f: seen });
  expect(seen).not.toContain(null);
});

it('LO-G a cold start: the kept rows show the sign, then the first read brings the pictures, no jump', async () => {
  const first = await open(photo(1, 3), photo(2, 1, { words: false, body: 'Photo' }));
  await first.unmount();
  let go: () => void = () => undefined;
  const answer = mockRead.getMockImplementation() as (a: Ask) => Promise<unknown>;
  mockRead.mockImplementation(async (a: Ask) => { await new Promise<void>((ok) => { go = ok; }); return answer(a); });
  const u = await render(<MessagesScreen />);
  await tick(50);
  const before = [parts(u, /^chat-photo-m/), parts(u, /^chat-photo-image/)];
  go();
  await tick(50);
  show({ g: { before, after: [parts(u, /^chat-photo-m/), parts(u, /^chat-photo-image/)] } });
  expect([before, parts(u, /^chat-photo-m/), parts(u, /^chat-photo-image/)]).toEqual([[4, 0], 4, 4]);
});

it('LO-H a new message while a photo is open leaves the photo open', async () => {
  const u = await open(photo(1, 2));
  await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
  server = [...server, say(499), photo(500, 1)];
  await act(async () => mockPing.arrives());
  await tick(100);
  expect([!!u.queryByTestId('chat-photo-viewer'), !!u.queryByText('2 of 2')]).toEqual([true, true]);
});
