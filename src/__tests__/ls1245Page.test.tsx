/** Seat LS, attack on the client's page. */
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
import WasScreen from '../screens/client/MessagesScreenWas';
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
it('LP9 with the call of the page: three pictures fail together, small and at full size; nothing goes round', async () => {
  const u = await open([photo(1, 3)]); await fireEvent.press(u.getByTestId('chat-photo-m1-0')); answers = 'no signal';
  let turns = 0; const n = mockRead.mock.calls.length;
  for (; turns < 10; turns += 1) { const left = u.queryAllByTestId(/^chat-photo-(image-m1|full)-/); if (!left.length) break; await act(async () => { left.forEach((p) => p.props.onError({ nativeEvent: {} })); }); }
  await tick(100); out(`LP9 turns ${turns}, reads ${mockRead.mock.calls.length - n}`);
  expect(turns).toBeLessThan(3);
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os }); });

const flat = (tree: unknown) => { const on: object[] = []; const go = (v: unknown): unknown => {
  if (typeof v === 'function') return 'fn'; if (!v || typeof v !== 'object') return v; if (on.includes(v)) return 'round'; on.push(v);
  const r = Array.isArray(v) ? v.map(go) : Object.fromEntries(Object.entries(v).filter(([k]) => !k.startsWith('_')).map(([k, x]) => [k, go(x)])); on.pop(); return r; };
  return JSON.stringify(go(tree)); };
it.only('LP1 a chat without photos is the same page as on main, part for part, after opening, a poll, an older page and with no signal', async () => {
  const SHARE = { card_type: 'share', ref_id: null, snapshot: { kind: 'weigh_in_run', value: 14, words: 'days in a row', from: '2026-10-04', to: '2026-10-17' } };
  const rows = [...Array.from({ length: 95 }, (_x, i) => say(i, i % 3 ? {} : { sender_id: 'client-1' })),
    say(95, { more: { reply_to: { id: 'm90', sender_id: 'client-1', kind: 'text', preview: 'number 90' } } }), say(96, { sender_id: 'client-1', more: { edited_at: '2026-12-24T12:00:00.000Z', pinned_at: '2026-12-24T12:00:00.000Z', read_at: '2026-12-24T12:00:00.000Z' } }),
    say(97, { more: { ai_draft_id: 'd1' } }), say(98, { deleted: true }), say(99, { sender_id: 'client-1', body: '', more: { card: SHARE } }), say(100, { more: { card: { card_type: 'time_offer', snapshot: {} } } }), say(101, { sender_id: 'client-1' }), say(102, { body: 'k' })];
  const walk = async (Page: React.ComponentType) => {
    jest.setSystemTime(START); mockPhone.clear(); queryClient.clear(); answers = 'yes'; reads = 0;
    const u = await open(rows, Page); const pics = [flat(u.toJSON())];
    await tick(61_000); pics.push(flat(u.toJSON()));
    await fireEvent.press(u.getByText('Load older')); await tick(100); pics.push(flat(u.toJSON()));
    const kept = mockPhone.get(cacheKeyFor('client-1'));
    await u.unmount(); answers = 'no signal'; const v = await open(rows, Page); pics.push(flat(v.toJSON())); await v.unmount();
    return { pics, kept };
  };
  const warm = await walk(WasScreen); const a = await walk(WasScreen); const b = await walk(MessagesScreen);
  const where = (x: string, y: string) => { let i = 0; while (i < x.length && x[i] === y[i]) i += 1; return i >= x.length && x.length === y.length ? 'alike' : `at ${i}: ${x.slice(Math.max(0, i - 120), i + 80)} <> ${y.slice(Math.max(0, i - 40), i + 80)}`; };
  a.pics.forEach((p, i) => out(`LP1 picture ${i}: main against main ${where(warm.pics[i], p)}; main against head ${where(p, b.pics[i])}`));
  out(`LP1 sizes ${a.pics.map((p) => p.length)} kept ${a.kept?.length} alike ${b.kept === a.kept}`);
  expect(b.pics.map((p, i) => p === a.pics[i])).toEqual([true, true, true, true]);
  expect(b.kept === a.kept).toBe(true);
});

it('LP2 60 photo rows on an older page, links run out, every drawn picture fails: how many reads', async () => {
  const u = await open([...Array.from({ length: 60 }, (_x, i) => photo(i, 3)), ...Array.from({ length: 100 }, (_x, i) => say(i + 60))]);
  await fireEvent.press(u.getByText('Load older')); await tick(100); await tick(2000);
  const drawn = () => u.queryAllByTestId(/^chat-photo-image-/);
  out(`LP2 rows of the older page drawn: ${new Set(drawn().map((p) => String(p.props.testID).split('-')[3])).size}, pictures ${drawn().length}`);
  await tick(16 * 60_000); const before = mockRead.mock.calls.length;
  await act(async () => { drawn().forEach((p) => p.props.onError({ nativeEvent: {} })); }); await tick(50);
  out(`LP2 at the same moment ${drawn().length} pictures back, reads ${mockRead.mock.calls.length - before}`);
  answers = 'no signal';
  await act(async () => { drawn().forEach((p) => p.props.onError({ nativeEvent: {} })); }); const b2 = mockRead.mock.calls.length; await tick(5 * 60_000);
  out(`LP2 five minutes with no signal: ${mockRead.mock.calls.length - b2} reads`);
  answers = 'yes'; await tick(61_000); const b3 = mockRead.mock.calls.length; out(`LP2 signal back: ${drawn().length} pictures`); await tick(5 * 60_000); out(`LP2 five quiet minutes: ${mockRead.mock.calls.length - b3} reads`);
});

it('LP3 the phone\'s clock against the server\'s: how often a picture gets a new link in ten minutes', async () => {
  for (const ahead of [0, 10, -10, 13.5, -16, 20].map((m) => m * 60_000)) {
    serverAhead = -ahead; reads = 0; queryClient.clear(); mockPhone.clear();
    const u = await open([photo(1)]); const links = new Set<unknown>([from(u, 'm1')]);
    for (let i = 0; i < 20; i += 1) { await tick(30_000); links.add(from(u, 'm1')); }
    out(`LP3 phone ahead by ${ahead / 60_000} min: ${links.size} links in ten minutes`);
    await u.unmount();
  }
});

it('LP4 the photo open at full size: its link is renewed, a message arrives, the first page is read; what the viewer does and what is marked read', async () => {
  const u = await open([photo(1, 2), say(2)]);
  await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
  await tick(13 * 60_000); const first = u.getByTestId('chat-photo-full-1').props.source.uri;
  await tick(2 * 60_000); const second = u.getByTestId('chat-photo-full-1').props.source.uri;
  out(`LP4 in the viewer: ${first} then ${second}, count ${u.queryByText('2 of 2') ? 'kept' : 'lost'}`);
  (api.post as jest.Mock).mockClear();
  server = [...server, say(400, { body: 'new one' })]; await act(async () => mockPing.arrives()); await tick(500);
  out(`LP4 viewer ${u.queryByTestId('chat-photo-viewer') ? 'open' : 'closed'}, marked while covered: ${JSON.stringify((api.post as jest.Mock).mock.calls.filter(([url]) => /read/.test(String(url))))}`);
  expect(u.queryByTestId('chat-photo-viewer')).toBeTruthy();
});

it('LP5 a message on an older page is deleted while its photo is open', async () => {
  const u = await open([photo(0, 1), ...Array.from({ length: 100 }, (_x, i) => say(i + 1))]);
  await fireEvent.press(u.getByText('Load older')); await tick(100); await tick(1000);
  await fireEvent.press(u.getByTestId('chat-photo-m0-0'));
  server = [photo(0, 1, { deleted: true }), ...server.slice(1)]; await act(async () => mockPing.arrives()); await tick(3 * 60_000);
  out(`LP5 viewer ${u.queryByTestId('chat-photo-viewer') ? 'open' : 'closed'}`);
});

it('LP6 the chat opened again: what stands before the first answer', async () => {
  const first = await open([photo(1, 2), photo(2, 1)]); await tick(500); await first.unmount();
  let go = () => undefined as void; const real = mockRead.getMockImplementation() as (a: Ask) => Promise<unknown>;
  mockRead.mockImplementation(async (a: Ask) => { await new Promise<void>((ok) => { go = ok; }); return real(a); });
  const u = await render(<MessagesScreen />); await tick(300);
  out(`LP6 before the answer: ${u.queryAllByTestId(/^chat-photo-m/).length} places, ${u.queryAllByTestId(/^chat-photo-image/).length} pictures`);
  go(); await tick(100); out(`LP6 after it: ${u.queryAllByTestId(/^chat-photo-image/).length} pictures`);
});

it('LP7 a file that is gone for good on the newest page: reads in ten minutes', async () => {
  const u = await open([photo(1), say(2)]); const n = mockRead.mock.calls.length; let failures = 0;
  for (let i = 0; i < 600; i += 1) { const p = u.queryByTestId('chat-photo-image-m1-0'); if (p) { failures += 1; await fireEvent(p, 'error', { nativeEvent: {} }); } await tick(1000); }
  out(`LP7 ${mockRead.mock.calls.length - n} reads (${asks().length} for the one row), the picture was tried ${failures} times`);
});

it('LP8 another person while a read of a photo is still out: nothing of the first person comes back', async () => {
  const u = await open([photo(1)]); let go = () => undefined as void; const real = mockRead.getMockImplementation() as (a: Ask) => Promise<unknown>;
  mockRead.mockImplementation(async (a: Ask) => { const r = await real(a); if (a.limit === 1) await new Promise<void>((ok) => { go = ok; }); return r; });
  await fireEvent(u.getByTestId('chat-photo-image-m1-0'), 'error', { nativeEvent: {} });
  server = []; mockUser.id = 'client-2'; await u.rerender(<MessagesScreen />); go(); await tick(500);
  expect(u.queryAllByTestId(/^chat-photo/).length).toBe(0);
  expect(mockPhone.get(cacheKeyFor('client-2')) ?? '').not.toMatch(/photos|files\.example/);
});
