/** Seat LS round 2, attack on the client's page. */
import React from 'react';
import { Platform } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import api from '../services/api';
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../theme/tokens').lightTokens }) }));
const mockPhone = new Map<string, string>();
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

type Row = { id: string; created_at: string; sender_id: string; body: string; photos?: number; deleted?: boolean; words?: boolean; more?: Record<string, unknown> };
type Ask = { before?: string; limit: number };
const START = Date.parse('2026-12-24T18:00:00.000Z');
let server: Row[] = [];
let reads = 0;
let answers: 'yes' | 'no signal' | 'closed' = 'yes';
let serverAhead = 0; // the server's clock against the phone's
let bad: string[] = []; // photos whose file is gone for good
const say = (i: number, o: Partial<Row> = {}): Row => ({ id: `m${i}`, sender_id: 'coach-9', body: `number ${i}`, created_at: new Date(START - (500 - i) * 60_000).toISOString(), ...o });
const photo = (i: number, photos = 1, o: Partial<Row> = {}) => say(i, { photos, words: true, ...o });
const wire = ({ photos, words, more, ...m }: Row) => ({
  coach_id: 'coach-9', client_id: 'client-1', read_at: null, ...m, body: m.deleted ? '' : m.body,
  card: photos && !m.deleted ? { card_type: 'photo', ref_id: null, snapshot: { photos: Array.from({ length: photos }, (_x, i) => ({ url: `https://files.example.com/${m.id}-${i}?token=${reads}`, width: 1536, height: 2048 })), expires_at: new Date(Date.now() + serverAhead + 900_000).toISOString(), words } } : null,
  ...more,
});
const out = (s: string) => process.stderr.write(`LS ${s}\n`);
const asks = () => mockRead.mock.calls.map(([ask]) => ask as Ask).filter((a) => a.limit === 1);
const tick = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
type U = Awaited<ReturnType<typeof render>>;
const from = (u: U, id: string, i = 0) => { const p = u.queryByTestId(`chat-photo-image-${id}-${i}`); return p && Number(String(p.props.source.uri).split('token=')[1]); };
const open = async (rows: Row[], Page: React.ComponentType = MessagesScreen) => { server = rows; const u = await render(<Page />); await tick(100); return u; };
const os = Platform.OS;
const n3 = [0, 1, 2];
const inboxRow = { thread_id: 't', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1', last_message: null, counterpart: { user_id: 'coach-9', display_name: 'Coach Nine' }, unread_count: 0, muted: false, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: '2026-12-24T18:00:00.000Z' };

beforeEach(() => {
  jest.useFakeTimers({ now: START, doNotFake: ['setImmediate', 'nextTick', 'queueMicrotask'] });
  jest.clearAllMocks();
  jest.replaceProperty(featureFlags, 'c3StyleB', true);
  jest.replaceProperty(featureFlags, 'romanDraftMark', true);
  jest.replaceProperty(featureFlags, 'shareSendV1', true);
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  mockPhone.clear(); queryClient.clear(); mockUser.id = 'client-1'; [reads, answers, serverAhead, bad] = [0, 'yes', 0, []];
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
/** What stands in each place: the read its link is of, the sign, or the plain cream. */
const small = (u: U, id: string, n = 3) => n3.slice(0, n).map((i) => from(u, id, i) ?? (u.getByTestId(`chat-photo-${id}-${i}`).children.length ? 'sign' : 'plain'));
const full = (u: U, n = 3) => n3.slice(0, n).map((i) => { const p = u.queryByTestId(`chat-photo-full-${i}`); return p ? `${String(p.props.source.uri).split('token=')[1]}${u.queryByTestId(`chat-photo-loading-${i}`) ? ' turns' : ''}` : 'sign'; });
const fail = async (u: U, what: RegExp) => { const all = u.queryAllByTestId(what).map((p) => p.props.onError as (e: unknown) => void); await act(async () => all.forEach((f) => f({ nativeEvent: {} }))); await tick(10); return all.length; };
const load = async (u: U, what: RegExp) => { const all = u.queryAllByTestId(what).map((p) => p.props.onLoad as undefined | ((e: unknown) => void)); await act(async () => all.forEach((f) => f?.({ nativeEvent: {} }))); };
const calls = () => mockRead.mock.calls.length;

it('RP1 first opening, a small one fails, no signal for five minutes, signal back', async () => {
  const u = await open([photo(1, 3), say(2)]);
  expect(small(u, 'm1')).toEqual([1, 1, 1]);
  answers = 'no signal'; await fail(u, /^chat-photo-image-m1-1$/);
  expect(small(u, 'm1')).toEqual([1, 'sign', 1]);
  const at = calls(); await tick(5 * 60_000);
  out(`RP1 five minutes: ${JSON.stringify(small(u, 'm1'))}, ${calls() - at} reads, ${asks().length} asks of the row`);
  expect(small(u, 'm1')).toEqual([1, 'sign', 1]);
  answers = 'yes'; await tick(60_000);
  out(`RP1 signal back: ${JSON.stringify(small(u, 'm1'))}`);
  expect(small(u, 'm1')).toEqual([1, reads, 1]);
  const b = asks().length; await tick(5 * 60_000); expect(asks().length).toBe(b);
});

it('RP2 all three at full size fail, the window stays open for five minutes without signal, signal back', async () => {
  const u = await open([photo(1, 3), say(2)]);
  await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
  expect(full(u)).toEqual(['1 turns', '1 turns', '1 turns']);
  answers = 'no signal'; await fail(u, /^chat-photo-full-/);
  expect([small(u, 'm1'), full(u)]).toEqual([[1, 1, 1], ['sign', 'sign', 'sign']]);
  const at = calls(); await tick(5 * 60_000);
  out(`RP2 five minutes: small ${small(u, 'm1')} full ${full(u)}, ${calls() - at} reads, count ${u.queryByText('2 of 3') ? 'there' : 'gone'}, close ${u.queryByLabelText('Close photo') ? 'there' : 'gone'}`);
  expect([small(u, 'm1'), full(u)]).toEqual([[1, 1, 1], ['sign', 'sign', 'sign']]);
  answers = 'yes'; await tick(60_000);
  out(`RP2 signal back: small ${small(u, 'm1')} full ${full(u)}`);
  expect(small(u, 'm1').every((v) => v === reads)).toBe(true);
  await load(u, /^chat-photo-full-/); expect(full(u).join()).not.toMatch(/turns|sign/);
  const b = calls(); await tick(5 * 60_000); out(`RP2 five quiet minutes: ${calls() - b} reads, ${asks().length} asks in all`);
  await fireEvent.press(u.getByLabelText('Close photo')); await tick(1000);
  expect(small(u, 'm1').join()).not.toMatch(/sign|plain/);
});

it('RP3 weak signal: the row is read, the pictures do not come; what happens to the small one that stood', async () => {
  const u = await open([photo(1, 3), say(2)]);
  await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
  await fail(u, /^chat-photo-full-1$/); // the read of the row answers
  out(`RP3 after the full size failed: small ${small(u, 'm1')} full ${full(u)}`);
  await fail(u, /^chat-photo-(image-m1|full)-1$/);
  out(`RP3 the new link fails too: small ${small(u, 'm1')} full ${full(u)}, asks ${asks().length}`);
  await fireEvent.press(u.getByLabelText('Close photo')); await tick(30_000); out(`RP3 half a minute later: small ${small(u, 'm1')}`);
  await tick(31_000); out(`RP3 a minute later: small ${small(u, 'm1')}`);
});

it('RP4 every picture fails for ever, small and at full size, the window open: reads in ten minutes', async () => {
  const u = await open([photo(1, 3), say(2)]); await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  const at = calls(); let tried = 0;
  for (let i = 0; i < 600; i += 1) { tried += await fail(u, /^chat-photo-(image-m1|full)-/); await tick(990); }
  out(`RP4 ${calls() - at} reads, ${asks().length} of them for the row, ${tried} failures`);
  expect(calls() - at).toBeLessThan(24); expect(tried).toBeLessThan(150);
});

it('RP5 an older page: the full size fails without signal, the small one stays, and with the signal the row is asked again and then no more', async () => {
  const u = await open([photo(0, 2), ...Array.from({ length: 100 }, (_x, i) => say(i + 1))]);
  await fireEvent.press(u.getByText('Load older')); await tick(100);
  await fireEvent.press(u.getByTestId('chat-photo-m0-0')); answers = 'no signal';
  await fail(u, /^chat-photo-full-/); await tick(5 * 60_000);
  out(`RP5 five minutes: small ${small(u, 'm0', 2)} full ${full(u, 2)}, asks ${asks().length}`);
  expect([small(u, 'm0', 2), full(u, 2)]).toEqual([[2, 2], ['sign', 'sign']]);
  answers = 'yes'; await tick(61_000); out(`RP5 signal back: small ${small(u, 'm0', 2)} full ${full(u, 2)}, asks ${asks().length}`);
  expect(small(u, 'm0', 2)).not.toEqual([2, 2]); expect(full(u, 2).join()).not.toMatch(/sign/);
  const b = asks().length; await tick(5 * 60_000); expect(asks().length).toBe(b);
});

it('RP6 the kept copy, five newer messages meanwhile: a kept photo that is no longer among the newest hundred', async () => {
  const rows = [photo(0, 2), ...Array.from({ length: 99 }, (_x, i) => say(i + 1))];
  const first = await open(rows); await tick(1000); await first.unmount(); mockRead.mockClear(); // a test's list draws every row it is asked to
  const u = await open([...rows, ...Array.from({ length: 1 }, (_x, i) => say(200 + i))]);
  const steps: string[] = [`${small(u, 'm0', 2)}`]; for (let i = 0; i < 4; i += 1) { await tick(30_000); steps.push(`${small(u, 'm0', 2)}`); }
  out(`RP6 every half minute: ${steps.join(' | ')}, asks ${asks().length}`);
  expect(small(u, 'm0', 2).join()).not.toMatch(/plain|sign/);
  const b = asks().length; await tick(5 * 60_000); expect(asks().length).toBe(b);
});

it('RP7 the small one fails while the full size stands there', async () => {
  const u = await open([photo(1, 1), say(2)]); await fireEvent.press(u.getByTestId('chat-photo-m1-0')); await load(u, /^chat-photo-full-/);
  answers = 'no signal'; await fail(u, /^chat-photo-image-m1-0$/);
  out(`RP7 small ${small(u, 'm1', 1)} full ${full(u, 1)}`);
});

it('RP8 after a full size that failed without signal, a tap on the small one that stayed', async () => {
  const u = await open([photo(1, 1), say(2)]); await fireEvent.press(u.getByTestId('chat-photo-m1-0')); answers = 'no signal'; await fail(u, /^chat-photo-full-/);
  await fireEvent.press(u.getByLabelText('Close photo')); await tick(1000); answers = 'yes';
  await fireEvent.press(u.getByTestId('chat-photo-m1-0')); out(`RP8 opened again at once with signal: ${full(u, 1)}, hint ${u.getByTestId('chat-photo-m1-0').props.accessibilityHint}`);
  const b = calls(); await tick(1000); out(`RP8 a second later ${full(u, 1)}, reads ${calls() - b}`); await tick(59_000); out(`RP8 a minute later ${full(u, 1)}`);
});

it('RP9 nothing of the mark for the kept copy or of a link is left in what the phone keeps', async () => {
  const u = await open([photo(1, 3), say(2)]); await fireEvent.press(u.getByTestId('chat-photo-m1-1')); await fail(u, /^chat-photo-full-/); await tick(61_000);
  const kept = mockPhone.get(cacheKeyFor('client-1')) as string; expect(kept).not.toMatch(/https?:|token/); out(`RP9 kept ${kept.slice(0, 420)}`);
  expect(JSON.stringify(mockTrack.mock.calls)).not.toMatch(/token|files\.example/);
});
