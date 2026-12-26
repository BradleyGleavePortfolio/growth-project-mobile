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

describe('one link for as long as it lives', () => {
  it('reads and pings bring new links: the picture keeps its first one until a minute before it runs out, then takes the new one', async () => {
    const u = await open(photo(1, 2));
    await act(async () => mockPing.arrives());
    await tick(1000);
    expect([reads, from(u, 'm1', 0), from(u, 'm1', 1)]).toEqual([2, 1, 1]);
    await tick(13 * 60_000);
    expect([reads > 10, from(u, 'm1')]).toEqual([true, 1]);
    await tick(62_000); // 14 minutes and a moment: it has less than a minute left
    expect(from(u, 'm1')).toBeGreaterThan(10);
    expect(asks()).toEqual([]);
  });

  it('60 photo rows read twice: every row that was there keeps its link, a new one has its own', () => {
    const page = (n: number) => { reads += 1; return Array.from({ length: n }, (_x, i) => photo(i, 3)).map((m) => ({ id: m.id, sender_role: 'coach' as const, created_at: m.created_at, v2: readThreadV2Fields(wire(m)) })); };
    const there = page(60);
    const again = withNewestPage(there, page(61), there);
    const tokens = (rows: typeof there) => rows.map((m) => m.v2.photos?.items.map((p) => p.url?.split('=')[1]).join());
    expect(tokens(again)).toEqual([...Array(60).fill('1,1,1'), '2,2,2']);
    expect(tokens(mergeById(there, page(60)))).toEqual(Array(60).fill('1,1,1'));
  });
});

describe('a picture that did not load', () => {
  it('asks for its own row once and takes the new link; the ones beside it keep theirs; again a minute later at the earliest', async () => {
    const u = await open(photo(1, 3), say(2));
    await fails(u, 'm1', 1);
    await tick(10);
    expect(asks()).toEqual([{ before: new Date(Date.parse(server[0].created_at) + 1).toISOString(), limit: 1 }]);
    expect([0, 1, 2].map((i) => from(u, 'm1', i))).toEqual([1, 2, 1]);
    await fails(u, 'm1', 1);
    await tick(10);
    expect([from(u, 'm1', 1), asks()]).toEqual([null, [expect.anything()]]);
    await tick(60_000); // the page's own read of the newest messages brings the next one
    expect([0, 1, 2].map((i) => from(u, 'm1', i))).toEqual([1, 3, 1]);
    await fails(u, 'm1', 1);
    await tick(10);
    expect([asks().length, from(u, 'm1', 1)]).toEqual([2, 4]);
  });

  it('on an older page, read once and never again, after 16 minutes; and with no signal it comes by itself later', async () => {
    const u = await open(photo(0, 2), ...Array.from({ length: 100 }, (_x, i) => say(i + 1)));
    await fireEvent.press(u.getByText('Load older'));
    await tick(100);
    expect(from(u, 'm0')).toBe(2);
    await tick(16 * 60_000);
    const before = reads;
    expect([from(u, 'm0'), asks()]).toEqual([2, []]);
    await fails(u, 'm0');
    await tick(10);
    expect([asks().length, from(u, 'm0', 0), from(u, 'm0', 1)]).toEqual([1, before + 1, before + 1]); // all of them ran out
    answers = 'no signal';
    await tick(60_000);
    await fails(u, 'm0');
    await tick(10);
    expect([asks().length, from(u, 'm0')]).toEqual([2, null]);
    answers = 'yes';
    await tick(60_000);
    expect([asks().length, from(u, 'm0')]).toEqual([3, reads]);
    await tick(5 * 60_000);
    expect(asks()).toHaveLength(3);
  });

  it('at full size alone (a gym without signal): the small one stays as it is, a new opening tries again at once, and the full size takes the new link when it comes', async () => {
    const u = await open(photo(1, 3), say(2));
    const small = () => [0, 1, 2].map((i) => stands(u, 'm1', i));
    const full = () => [0, 1, 2].map((i) => Number(u.queryByTestId(`chat-photo-full-${i}`)?.props.source.uri.split('token=')[1] ?? 0));
    const fullFails = () => fireEvent(u.getByTestId('chat-photo-full-1'), 'error', { nativeEvent: {} });
    answers = 'no signal';
    await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
    await fullFails();
    await tick(10);
    expect([small(), full(), asks().length]).toEqual([[1, 1, 1], [1, 0, 1], 1]);
    await fireEvent.press(u.getByLabelText('Close photo'));
    await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
    expect(full()).toEqual([1, 1, 1]);
    await fullFails();
    expect([small(), full()]).toEqual([[1, 1, 1], [1, 0, 1]]);
    await fireEvent.press(u.getByLabelText('Close photo'));
    await tick(5 * 60_000);
    expect(small()).toEqual([1, 1, 1]);
    answers = 'yes';
    await tick(60_000);
    expect(small()).toEqual([1, 1, 1]);
    await fireEvent.press(u.getByTestId('chat-photo-m1-1'));
    expect(full()).toEqual([1, reads, 1]);
  });

  it('at full size alone on an older page: its row is asked for again each minute until the next link has come', async () => {
    const u = await open(photo(0), ...Array.from({ length: 100 }, (_x, i) => say(i + 1)));
    await fireEvent.press(u.getByText('Load older'));
    await tick(100);
    answers = 'no signal';
    await fireEvent.press(u.getByTestId('chat-photo-m0-0'));
    await fireEvent(u.getByTestId('chat-photo-full-0'), 'error', { nativeEvent: {} });
    await tick(10);
    expect([asks().length, stands(u, 'm0'), !!u.queryByTestId('chat-photo-full-0')]).toEqual([1, 2, false]);
    await tick(2 * 60_000);
    expect(asks()).toHaveLength(3);
    answers = 'yes';
    await tick(60_000);
    expect([asks().length, stands(u, 'm0'), !!u.queryByTestId('chat-photo-full-0')]).toEqual([4, 2, true]);
    await tick(3 * 60_000);
    expect(asks()).toHaveLength(4);
  });

  it.each([['brings its link', undefined, 'link'], ['has no link', 0, 'sign']])('kept for the next start and no longer among the newest hundred: its own row is asked for, and %s', async (_name, without, after) => {
    const first = await open(photo(0), ...Array.from({ length: 99 }, (_x, i) => say(i + 1)));
    await tick(1000);
    await first.unmount();
    const u = await open(photo(0, 1, { without }), ...Array.from({ length: 100 }, (_x, i) => say(i + 1)));
    expect([stands(u, 'm0'), asks()]).toEqual(['plain', []]);
    await tick(61_000);
    expect([asks().length, stands(u, 'm0')]).toEqual([1, after === 'link' ? expect.any(Number) : 'sign']);
  });

  it('the answer is another message of the same moment: its photo is never taken for this one', async () => {
    const u = await open(photo(1), photo(2, 1, { created_at: photo(1).created_at }));
    await fails(u, 'm1');
    await tick(10);
    expect([asks().length, stands(u, 'm1'), stands(u, 'm2')]).toEqual([1, 'sign', 1]);
    await tick(60_000);
    expect(u.getByTestId('chat-photo-image-m1-0').props.source.uri).toMatch(/m1-0\?token=3$/);
  });

  it('its row was deleted meanwhile: the message says so', async () => {
    const u = await open(photo(1));
    server = [photo(1, 1, { deleted: true })];
    await fails(u, 'm1');
    await tick(10);
    expect([!!u.getByText('Message deleted'), parts(u)]).toEqual([true, 0]);
  });

  it('a late answer brings links alone: words changed or a message deleted meanwhile stay so', async () => {
    const u = await open(photo(1), photo(2));
    const late: (() => void)[] = [];
    const answer = mockRead.getMockImplementation() as (ask: Ask) => Promise<unknown>;
    mockRead.mockImplementation(async (ask: Ask) => {
      const now = await answer(ask);
      if (ask.limit === 1) await new Promise<void>((go) => { late.push(go); });
      return now;
    });
    await fails(u, 'm1');
    await fails(u, 'm2');
    server = [photo(1, 1, { body: 'new words' }), photo(2, 1, { deleted: true })];
    await act(async () => mockPing.arrives());
    await tick(1000);
    late.forEach((go) => go());
    await tick(10);
    expect([late.length, !!u.getByText('new words'), !!u.getByText('Message deleted'), from(u, 'm1'), from(u, 'm2')]).toEqual([2, true, true, 4, null]);
  });
});

it('a message that comes in behind a photo at full size counts as read when the photo is closed, not before', async () => {
  const marks = () => (api.post as jest.Mock).mock.calls.filter(([url]) => String(url).endsWith('/read')).map(([, body]) => body.up_to_message_id);
  const u = await open(photo(1));
  await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
  server = [...server, say(2)];
  await act(async () => mockPing.arrives());
  await tick(1000);
  expect([!!u.getByText('number 2'), marks()]).toEqual([true, ['m1']]);
  await fireEvent.press(u.getByLabelText('Close photo'));
  await tick(10);
  expect(marks()).toEqual(['m1', 'm2']);
});

it('at the next start a photo shows its plain place until a read has answered; the sign only where that brought no link', async () => {
  const first = await open(photo(1, 2, { without: 1 }));
  expect([stands(first, 'm1', 0), stands(first, 'm1', 1)]).toEqual([1, 'sign']);
  await tick(1000);
  await first.unmount();
  answers = 'no signal';
  const u = await open(...server);
  expect([stands(u, 'm1', 0), stands(u, 'm1', 1)]).toEqual(['plain', 'plain']);
  answers = 'yes';
  await tick(60_000);
  expect([stands(u, 'm1', 0), stands(u, 'm1', 1)]).toEqual([reads, 'sign']);
  await fails(u, 'm1');
  await tick(10);
  expect(asks()).toHaveLength(1);
  answers = 'no signal';
  await fails(u, 'm1');
  await tick(10);
  expect([stands(u, 'm1', 0), stands(u, 'm1', 1)]).toEqual(['sign', 'sign']); // it did not load: the sign, as before
});

describe('nothing of a photo stays behind', () => {
  it('the phone keeps the row with its shape and without a link, and draws it so at the next start; no link in a log or an event', async () => {
    const logs = (['log', 'info', 'warn', 'error', 'debug'] as const).map((k) => jest.spyOn(console, k).mockImplementation(() => undefined));
    const u = await open(photo(1, 2), photo(2, 1, { words: false, body: 'Photo' }));
    await fails(u, 'm2');
    await tick(61_000);
    const kept = mockPhone.get(cacheKeyFor('client-1')) as string;
    expect(kept).not.toMatch(/https?:|token/);
    expect(JSON.parse(kept)[1].v2.photos).toMatchObject({ items: [{ url: null, width: 1536, height: 2048 }], words: false });
    await u.unmount();
    answers = 'no signal';
    const next = await open(...server);
    expect(next.getAllByTestId(/^chat-photo-m/)).toHaveLength(3);
    expect(parts(next, /^chat-photo-image/)).toBe(0);
    answers = 'yes';
    await tick(60_000);
    expect([from(next, 'm1'), from(next, 'm2')]).toEqual([reads, reads]);
    expect(JSON.stringify([logs.map((l) => l.mock.calls), mockTrack.mock.calls])).not.toMatch(/files\.example|token/);
  });

  it.each(['deleted', 'closed', 'another account'])('%s: the photo goes from the page, and the one at full size closes', async (how) => {
    const u = await open(photo(1, 2), say(2));
    await fireEvent.press(u.getByTestId('chat-photo-m1-0'));
    expect(u.getByTestId('chat-photo-viewer')).toBeTruthy();
    if (how === 'deleted') server = [photo(1, 2, { deleted: true }), say(2)];
    if (how === 'closed') answers = 'closed';
    if (how === 'another account') { server = []; mockUser.id = 'client-2'; await u.rerender(<MessagesScreen />); } else await act(async () => mockPing.arrives());
    await tick(100);
    expect(parts(u)).toBe(0);
  });
});

describe('a hold on a photo without words, on an iPhone', () => {
  const plain = { words: false, body: 'Photo' };
  const hold = async (u: U, id: string) => {
    jest.spyOn(ActionSheetIOS, 'dismissActionSheet').mockImplementation(() => undefined);
    const sheet = jest.spyOn(ActionSheetIOS, 'showActionSheetWithOptions').mockClear().mockImplementation(() => undefined);
    await fireEvent(u.getByTestId(`chat-photo-${id}-0`), 'longPress');
    await tick(10);
    return sheet.mock.calls;
  };
  /** What the menu offered, and Cancel. */
  const offered = async (u: U, id: string) => {
    const [call] = await hold(u, id);
    if (call) await act(async () => call[1](call[0].options.length - 1));
    return call?.[0].options;
  };

  it('offers Reply, Pin and Report, and the reply says Photo', async () => {
    const [[menu, choose]] = await hold(await open(photo(1, 1, plain)), 'm1');
    expect(menu.options).toEqual(['Reply', 'Pin', 'Report Message', 'Cancel']);
    await act(async () => choose(0));
    expect(screen.getByText('Photo')).toBeTruthy(); // the line over the box; in the chat the word is not drawn
  });

  it('offers no Copy either while the chat has not answered yet; an own one has nothing to offer then', async () => {
    const first = await open(photo(1, 1, plain), photo(2, 1, { ...plain, sender_id: 'client-1' }), photo(3));
    await tick(1000);
    await first.unmount();
    answers = 'no signal';
    const u = await open(...server);
    expect([await offered(u, 'm2'), await offered(u, 'm1'), await offered(u, 'm3')]).toEqual([undefined, ['Report Message', 'Cancel'], ['Copy', 'Report Message', 'Cancel']]);
  });
});
