/**
 * CHAT-PHOTO-SEE-M on the client's chat. The server below answers as the real one does: a photo's link is another one at
 * every read and is good for 900 s; the newest `limit` rows, or those strictly before a time; a deleted row has no card.
 */
import React from 'react';
import { ActionSheetIOS, Platform } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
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
import { mergeById, withNewestPage } from '../components/messaging/threadPage';
import { readThreadV2Fields } from '../components/messaging/threadV2';

type Row = { id: string; created_at: string; sender_id: string; body: string; photos?: number; without?: number; deleted?: boolean; words?: boolean };
type Ask = { before?: string; limit: number };
const START = Date.parse('2026-12-24T18:00:00.000Z');
let server: Row[] = [];
let reads = 0;
let answers: 'yes' | 'no signal' | 'closed' = 'yes';
const say = (i: number, o: Partial<Row> = {}): Row => ({ id: `m${i}`, sender_id: 'coach-9', body: `number ${i}`, created_at: new Date(START - (500 - i) * 60_000).toISOString(), ...o });
const photo = (i: number, photos = 1, o: Partial<Row> = {}) => say(i, { photos, words: true, ...o });
const wire = ({ photos, words, without, ...m }: Row) => ({
  coach_id: 'coach-9', client_id: 'client-1', read_at: null, ...m, body: m.deleted ? '' : m.body,
  card: photos && !m.deleted ? { card_type: 'photo', ref_id: null, snapshot: {
    photos: Array.from({ length: photos }, (_x, i) => ({ url: i === without ? null : `https://files.example.com/${m.id}-${i}?token=${reads}`, width: 1536, height: 2048 })),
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
/** The same, and where no picture is: the plain place, or the image sign in it. */
const stands = (u: U, id: string, i = 0) => from(u, id, i) ?? (u.getByTestId(`chat-photo-${id}-${i}`).children.length ? 'sign' : 'plain');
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

/* LO round 2, own cases. Never merge. */
const out = (s: string) => process.stderr.write(`LO2 ${s}\n`);
const three = (u: U, id = 'm1') => [0, 1, 2].map((i) => stands(u, id, i));
const big = (u: U) => [0, 1, 2].map((i) => {
  const p = u.queryByTestId(`chat-photo-full-${i}`);
  if (!p) return u.queryByTestId(`chat-photo-page-${i}`) ? 'sign' : 'closed';
  return `${String(p.props.source.uri).split('token=')[1]}${u.queryByTestId(`chat-photo-loading-${i}`) ? ' loading' : ' there'}`;
});
const way = (u: U) => (u.queryByTestId('chat-photo-viewer') ? (u.queryByLabelText('Close photo') ? 'way out' : 'NO WAY OUT') : 'chat');
const all = (u: U, id = 'm1') => JSON.stringify({ small: three(u, id), full: big(u), at: way(u) });
const loads = (u: U, i: number) => fireEvent(u.getByTestId(`chat-photo-full-${i}`), 'load', { nativeEvent: {} });
const bigFails = (u: U, i: number) => fireEvent(u.getByTestId(`chat-photo-full-${i}`), 'error', { nativeEvent: {} });

it('A1 the gym: each step, three photos', async () => {
  const u = await open(photo(1, 3), say(2));
  out(`A1 opened ${all(u)}`);
  answers = 'no signal';
  await fails(u, 'm1', 1); await tick(10); out(`A1 small 2 failed ${all(u)}`);
  await fireEvent.press(u.getByTestId('chat-photo-m1-1')); out(`A1 tap on the sign ${all(u)}`);
  await fireEvent.press(u.getByTestId('chat-photo-m1-0')); out(`A1 opened 1 ${all(u)}`);
  await loads(u, 0); await bigFails(u, 2); await tick(10); out(`A1 full 1 there, full 3 failed ${all(u)}`);
  await tick(5 * 60_000); out(`A1 five minutes without signal ${all(u)}`);
  expect([three(u), way(u)]).toEqual([[1, 'sign', 1], 'way out']);
  await fireEvent.press(u.getByLabelText('Close photo')); out(`A1 closed ${all(u)}`);
  await fireEvent.press(u.getByTestId('chat-photo-m1-2')); out(`A1 opened 3 again, no signal ${all(u)}`);
  expect(way(u)).toBe('way out');
  answers = 'yes'; await tick(60_000); out(`A1 signal back, a minute later, still open ${all(u)}`);
  await loads(u, 2); await fireEvent.press(u.getByLabelText('Close photo')); out(`A1 closed ${all(u)}`);
  expect(three(u).every((v) => typeof v === 'number')).toBe(true);
  await u.unmount(); answers = 'no signal';
  const v = await open(...server); out(`A1 back in the chat without signal ${all(v)}`);
  await tick(5 * 60_000); out(`A1 five minutes later ${all(v)} says "${v.queryByText(/could not be loaded/)?.props.children ?? ''}"`);
  answers = 'yes'; await tick(60_000); out(`A1 signal back ${all(v)}`);
  expect(three(v).every((x) => typeof x === 'number')).toBe(true);
});

it('A2 a weak signal: the page is read, pictures do not come', async () => {
  const u = await open(photo(1, 3), say(2));
  await fireEvent.press(u.getByTestId('chat-photo-m1-1')); await loads(u, 0); await loads(u, 2);
  await bigFails(u, 1); await tick(500); out(`A2 full 2 failed, the row was read again ${all(u)}`);
  await fireEvent.press(u.getByLabelText('Close photo'));
  await fails(u, 'm1', 1); await tick(500); out(`A2 the small one did not come under its new link ${all(u)}`);
  let away = 0; let tries = 0;
  for (let i = 0; i < 300; i += 1) {
    if (typeof stands(u, 'm1', 1) === 'number') { tries += 1; await fails(u, 'm1', 1); } else away += 1;
    await tick(1000);
  }
  out(`A2 five minutes: sign ${away} s of 300, tried ${tries} times ${all(u)}`);
  await tick(61_000); out(`A2 better signal ${all(u)}`);
  expect(typeof stands(u, 'm1', 1)).toBe('number');
});

it('A3 the small one fails late, while the full size is there', async () => {
  const u = await open(photo(1, 3), say(2));
  await fireEvent.press(u.getByTestId('chat-photo-m1-1')); await loads(u, 1);
  answers = 'no signal'; await fails(u, 'm1', 1); await tick(10); out(`A3 ${all(u)}`);
  expect(way(u)).toBe('way out');
  answers = 'yes'; await tick(60_000); out(`A3 signal back ${all(u)}`);
});

it('A4 an older page: a full size fails without signal; its row is asked for again by itself', async () => {
  const u = await open(photo(0, 3), ...Array.from({ length: 100 }, (_x, i) => say(i + 1)));
  await fireEvent.press(u.getByText('Load older')); await tick(100); out(`A4 opened ${JSON.stringify(three(u, 'm0'))}`);
  answers = 'no signal';
  await fireEvent.press(u.getByTestId('chat-photo-m0-1')); await bigFails(u, 1); await tick(10); out(`A4 failed ${all(u, 'm0')}`);
  const small = three(u, 'm0');
  await fireEvent.press(u.getByLabelText('Close photo'));
  await tick(3 * 60_000); expect(three(u, 'm0')).toEqual(small);
  answers = 'yes'; await tick(61_000); out(`A4 signal back, asked ${asks().length} times ${JSON.stringify(three(u, 'm0'))}`);
  await fireEvent.press(u.getByTestId('chat-photo-m0-1')); out(`A4 opened again ${all(u, 'm0')}`);
  expect(big(u)[1]).toMatch(/loading$/);
});

it('A5 the kept copy: a photo the newest page no longer reaches', async () => {
  const first = await open(photo(0, 1), ...Array.from({ length: 99 }, (_x, i) => say(i + 1))); await tick(1000); await first.unmount();
  const u = await open(photo(0, 1), ...Array.from({ length: 104 }, (_x, i) => say(i + 1)));
  const at0 = () => (u.queryByTestId('chat-photo-m0-0') ? stands(u, 'm0') : 'not on the page');
  out(`A5 opened ${at0()}`); await tick(61_000); out(`A5 a minute later ${at0()}, asked ${asks().length}`);
});

it('A6 the photo is there at full size and its new link does not load; five minutes without signal over the end of a link', async () => {
  const u = await open(photo(1, 3), say(2));
  await fireEvent.press(u.getByTestId('chat-photo-m1-1')); for (const i of [0, 1, 2]) await loads(u, i);
  await tick(12 * 60_000); answers = 'no signal'; await tick(5 * 60_000); out(`A6 17 minutes, the last 5 without signal ${all(u)}`);
  expect(big(u)).toEqual(['1 there', '1 there', '1 there']);
  answers = 'yes'; await tick(60_000); out(`A6 signal back ${all(u)}`);
  await bigFails(u, 1); await tick(500); out(`A6 the new link failed at full size ${all(u)}`);
  expect(way(u)).toBe('way out');
});

it('A7 open each, close each, in a row, on an iPhone that says its window is gone', async () => {
  const u = await open(photo(1, 3), say(2)); const seen: string[] = [];
  for (const i of [0, 1, 2]) {
    await fireEvent.press(u.getByTestId(`chat-photo-m1-${i}`)); seen.push(`${way(u)} ${u.queryByText(`${i + 1} of 3`) ? i + 1 : 'wrong'}`);
    await loads(u, i); await fireEvent.press(u.getByLabelText('Close photo')); await tick(400); seen.push(`${way(u)} ${three(u).join()}`);
  }
  out(`A7 ${seen.join(' | ')}`);
  expect(seen).toEqual(['way out 1', 'chat 1,1,1', 'way out 2', 'chat 1,1,1', 'way out 3', 'chat 1,1,1']);
});
