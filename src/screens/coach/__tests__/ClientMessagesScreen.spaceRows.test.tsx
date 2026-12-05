/**
 * DM-PARITY-CC-COACH-M (owner 203-D67, #ALM-E56: "DM's should be as close to spaces as possible ... make it exactly like
 * its already made in other spaces"): the coach's coaching chat on the shared 1:1 body (space-chat/one-to-one), behind
 * the server switch messaging_space_rows_off (DM-PARITY-CC-SWITCH-BE, b#1279). While messaging_core_v2 is on and the
 * switch is read as off: space rows, the space composer under the coach's own draft key, the space outbox under a cc:
 * key (the same idempotency key on Try again), the New messages line from read_at, read marks unchanged, the quote, the
 * report reasons mapped onto the five wire reasons, Block on the shared list, Delete for everyone that leaves no row, the
 * pins bar and the bell. The switch on, v2 off, or a flag map without the switch: today's screen. Made-up people only.
 * The HTTP layer (services/api) is stood in, not the wire modules, so each case proves screen -> route and body.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] };
  return { prefsStorage: store, cacheStorage: store };
});
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: jest.fn(() => jest.fn()), fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
jest.mock('../../../lib/userCache', () => ({ readUserCacheSync: () => ({ id: 'coach-1' }) }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));

const mockRows: Array<Record<string, unknown>> = [];
const mockHeaders: Record<string, string> = {};
const mockGetClientMessages = jest.fn(async (..._a: unknown[]) => ({ data: { messages: mockRows }, headers: { ...mockHeaders } }));
const mockLegacySend = jest.fn();
const mockLegacyRead = jest.fn(async (..._a: unknown[]) => ({ data: {} }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  coachApi: {
    getClientMessages: (...a: unknown[]) => mockGetClientMessages(...a),
    markClientThreadRead: (...a: unknown[]) => mockLegacyRead(...a),
    sendClientMessage: (...a: unknown[]) => mockLegacySend(...a),
  },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined, onRealtimeAuthRefresh: () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1', name: 'Sam Okafor', firstName: 'Sam' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
const mockFlags: { flags: Record<string, boolean | undefined> } = { flags: {} };
jest.mock('../../../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => mockFlags }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn(), getState: () => ({ routeNames: [] }) }),
    useRoute: () => ({ params: { clientId: 'client-1', clientName: 'Alice Smith' } }),
    usePreventRemove: jest.fn(),
    useFocusEffect: (cb: () => () => void) => {
      const R = require('react');
      // eslint-disable-next-line react-hooks/exhaustive-deps
      R.useEffect(() => cb(), [cb]);
    },
  };
});
// Every SafetyMenu the shared body draws, with the props it was given (the row's ••• and the hold sheet's way in).
const mockMenus: Array<Record<string, unknown>> = [];
jest.mock('../../../components/community/SafetyMenu', () => {
  const ReactActual = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  function MockSafetyMenu(p: Record<string, unknown> & { testID: string; ref?: unknown }) {
    mockMenus.push(p);
    ReactActual.useImperativeHandle(p.ref, () => ({ open: () => true, block: () => true }));
    return p.trigger === false ? null : <Text testID={p.testID}>menu</Text>;
  }
  return { __esModule: true, default: MockSafetyMenu };
});

/* eslint-disable @typescript-eslint/no-var-requires */
const api = require('../../../services/api').default as Record<'get' | 'post' | 'put' | 'patch' | 'delete', jest.Mock>;
const ClientMessagesScreen = require('../ClientMessagesScreen').default as React.ComponentType;
const { authEvents } = require('../../../utils/authEvents') as typeof import('../../../utils/authEvents');
const { useBlockedUsersStore } = require('../../../store/blockedUsersStore') as typeof import('../../../store/blockedUsersStore');
const { COMMUNITY_WIRE_REASON, communityReportWire } = require('../../../api/ccChatTransport') as typeof import('../../../api/ccChatTransport');
/* eslint-enable @typescript-eslint/no-var-requires */

const BASE = '/coach/clients/client-1/messages';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const at = (min: number) => new Date(Date.UTC(2026, 11, 4, 15, min)).toISOString();
const row = (o: Record<string, unknown>) => ({ coach_id: 'coach-1', client_id: 'client-1', read_at: null, ...o });
const settle = () => act(async () => { for (let i = 0; i < 12; i += 1) await new Promise((r) => setTimeout(r, 0)); });
const axiosErr = (status: number, data: Record<string, unknown> = {}) =>
  Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });
const store = () => (jest.requireMock('expo-secure-store') as { __store: Map<string, string> }).__store;
const sends = () => api.post.mock.calls.filter(([u]) => u === BASE);
/** The next send (POST to the thread, not its read mark) fails with `err`; every other call as before. */
const failNextSend = (err: unknown) => {
  const before = api.post.getMockImplementation();
  let used = false;
  api.post.mockImplementation(async (url: string, ...rest: unknown[]) => {
    if (url === BASE && !used) { used = true; throw err; }
    return before?.(url, ...rest);
  });
};
const menuFor = (id: string) => [...mockMenus].reverse().find((m) => m.targetId === id && m.trigger !== false);

let alert: jest.SpyInstance;
beforeEach(() => {
  authEvents.emit('logout');
  store().set('supabase_token', 'tok-coach-1');
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  mockFlags.flags = { messaging_core_v2: true, messaging_space_rows_off: false };
  mockMenus.length = 0;
  useBlockedUsersStore.setState({ blocked: [] }); // a Block in one case never closes the next one's chat
  Object.keys(mockHeaders).forEach((k) => delete mockHeaders[k]);
  mockRows.length = 0;
  mockRows.push(
    row({ id: 'm1', sender_id: 'client-1', body: 'hello coach', created_at: at(1), read_at: at(2) }),
    row({ id: 'c1', sender_id: 'coach-1', body: 'hi Alice', created_at: at(3), edited_at: at(4) }),
    row({ id: 'm2', sender_id: 'client-1', body: 'new from the client', created_at: at(5) }),
  );
  Object.values(api).forEach((m) => m.mockReset());
  mockGetClientMessages.mockClear();
  mockLegacyRead.mockClear();
  mockLegacySend.mockReset();
  api.get.mockImplementation(async (url: string) => (url === `${BASE}/pins` ? { data: { items: [] } } : { data: {} }));
  api.post.mockImplementation(async (url: string, body: Record<string, unknown>) => (url === BASE
    ? { data: row({ id: `srv-${String(body.client_message_id).slice(0, 4)}`, sender_id: 'coach-1', body: body.body, created_at: at(9), client_message_id: body.client_message_id }) }
    : { data: {} }));
  api.delete.mockResolvedValue({ data: {} });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => alert.mockRestore());

const draw = async () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const r = await render(<QueryClientProvider client={qc}><ClientMessagesScreen /></QueryClientProvider>);
  await settle();
  return r;
};
type R = Awaited<ReturnType<typeof draw>>;
const keys = (r: R) => (r.getByTestId('space-chat-list').props.data as Array<{ key: string }>).map((i) => i.key);
const type = async (r: R, text: string) => {
  await fireEvent.changeText(r.getByTestId('space-chat-composer-field'), text);
  await fireEvent.press(r.getByTestId('space-chat-composer-send'));
  await settle();
};

describe('DM-PARITY-CC-COACH-M: the switch', () => {
  it('messaging_core_v2 on and the switch read as off: the shared 1:1 body with space rows under today\'s header', async () => {
    const r = await draw();
    expect(r.getByTestId('one-to-one-chat')).toBeTruthy();
    expect(r.getByTestId('space-chat-row-m1')).toBeTruthy();
    expect(r.getByTestId('space-chat-row-c1')).toBeTruthy();
    expect(r.getAllByText('Alice Smith').length).toBeGreaterThan(0);
    expect(r.getByText('Client · Tap for details')).toBeTruthy();
    expect(r.getByTestId('coach-thread-header')).toBeTruthy();
    expect(r.getByTestId('thread-mute-button')).toBeTruthy();
    expect(r.getByTestId('space-chat-composer-field').props.maxLength).toBe(4000);
  });
  it.each([
    ['the switch on (messaging_space_rows_off true)', { messaging_core_v2: true, messaging_space_rows_off: true }],
    ['messaging_core_v2 off', { messaging_core_v2: false, messaging_space_rows_off: false }],
    ['a flag map without the switch', { messaging_core_v2: true }],
  ])('%s: today\'s screen, exactly (bubbles, the 2000 box, no shared body)', async (_name, flags) => {
    mockFlags.flags = flags;
    const r = await draw();
    expect(r.queryByTestId('one-to-one-chat')).toBeNull();
    expect(r.getByLabelText(/Message: hello coach/)).toBeTruthy();
    expect(r.getByLabelText('Message text').props.maxLength).toBe(2000);
  });
});

describe('DM-PARITY-CC-COACH-M: the space outbox under a cc: key', () => {
  it('a send goes out once, with the row key as client_message_id and as the Idempotency-Key, and its reply', async () => {
    const r = await draw();
    await type(r, 'see you at six');
    expect(sends()).toHaveLength(1);
    const [, body, cfg] = sends()[0] as [string, Record<string, unknown>, { headers: Record<string, string> }];
    expect(body).toEqual({ body: 'see you at six', client_message_id: expect.stringMatching(UUID) });
    expect(cfg.headers['Idempotency-Key']).toBe(body.client_message_id);
    expect(mockLegacySend).not.toHaveBeenCalled();
    expect(alert).not.toHaveBeenCalledWith('Failed to send', expect.anything());
  });
  it('Not sent, then Try again: the same key goes again (never a second message)', async () => {
    failNextSend(axiosErr(500));
    const r = await draw();
    await type(r, 'one message only');
    expect(r.getByTestId(/^space-chat-failed-/).props.children).toBe('Not sent');
    const retry = r.getByTestId(/^space-chat-retry-/);
    await fireEvent.press(retry);
    await settle();
    expect(sends()).toHaveLength(2);
    const first = (sends()[0][1] as Record<string, unknown>).client_message_id;
    expect((sends()[1][1] as Record<string, unknown>).client_message_id).toBe(first);
    expect((sends()[1][2] as { headers: Record<string, string> }).headers['Idempotency-Key']).toBe(first);
  });
  it('the client blocked me (403 BLOCKED on send): the chat closes, the row stays as Not sent, no box', async () => {
    failNextSend(axiosErr(403, { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' }));
    const r = await draw();
    await type(r, 'are you there');
    await waitFor(() => expect(r.getByTestId('space-chat-no-access')).toBeTruthy());
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(r.getByTestId(/^space-chat-failed-/).props.children).toBe('Not sent');
  });
});

describe('DM-PARITY-CC-COACH-M: reading', () => {
  it('the New messages line sits above the first client message after the last one read (read_at)', async () => {
    const r = await draw();
    const k = keys(r).reverse(); // oldest first
    expect(k.indexOf('new-line')).toBe(k.indexOf('m2') - 1);
    expect(k.indexOf('new-line')).toBeGreaterThan(k.indexOf('c1'));
  });
  it('KT-10: a full first page (100) lets the list read the page before its oldest row, and that page joins the stream', async () => {
    mockRows.length = 0;
    for (let i = 0; i < 100; i += 1) {
      mockRows.push(row({ id: `p${i}`, sender_id: 'client-1', body: `row ${i}`, created_at: new Date(Date.UTC(2026, 11, 4, 16, 0, i)).toISOString(), read_at: at(59) }));
    }
    const older = row({ id: 'older-1', sender_id: 'client-1', body: 'from page two', created_at: at(0), read_at: at(59) });
    const first = mockGetClientMessages.getMockImplementation();
    mockGetClientMessages.mockImplementation(async (..._a: unknown[]) => ((_a[1] as { before?: string } | undefined)?.before
      ? { data: { messages: [older] }, headers: {} } : { data: { messages: mockRows }, headers: { ...mockHeaders } }));
    try {
      const r = await draw();
      expect(keys(r)).not.toContain('older-1');
      await act(async () => { r.getByTestId('space-chat-list').props.onEndReached(); });
      await settle();
      expect(mockGetClientMessages).toHaveBeenCalledWith('client-1', { before: mockRows[0].created_at, limit: 100 });
      expect(keys(r)).toContain('older-1');
    } finally {
      if (first) mockGetClientMessages.mockImplementation(first);
    }
  });
  it('my own unread messages never draw the New line (only the client\'s read_at counts)', async () => {
    mockRows.length = 0;
    mockRows.push(
      row({ id: 'm1', sender_id: 'client-1', body: 'hello coach', created_at: at(1), read_at: at(2) }),
      row({ id: 'c1', sender_id: 'coach-1', body: 'hi Alice', created_at: at(3) }),
      row({ id: 'c2', sender_id: 'coach-1', body: 'and again', created_at: at(5) }),
    );
    const r = await draw();
    expect(keys(r)).not.toContain('new-line');
  });
  it('read marks unchanged: the newest client message is read on open, so the cross-pillar count clears', async () => {
    await draw();
    expect(api.post).toHaveBeenCalledWith(`${BASE}/read`, { up_to_message_id: 'm2' }, expect.anything());
  });
  it('a reply carries its quote (the client\'s name and words) above the row', async () => {
    mockRows.push(row({ id: 'c3', sender_id: 'coach-1', body: 'yes', created_at: at(7),
      reply_to_id: 'm2', reply_to: { id: 'm2', sender_id: 'client-1', kind: 'text', preview: 'new from the client' } }));
    const r = await draw();
    expect(r.getByLabelText(/^Replying to Alice Smith: new from the client\./)).toBeTruthy();
  });
  it('a deleted message leaves no row (as in a space)', async () => {
    mockRows.push(row({ id: 'gone', sender_id: 'client-1', body: null, deleted: true, created_at: at(6) }));
    const r = await draw();
    expect(keys(r)).not.toContain('gone');
    expect(r.queryByText('Message deleted')).toBeNull();
  });
  it('the pins bar and the bell stay', async () => {
    api.get.mockImplementation(async (url: string) => (url === `${BASE}/pins`
      ? { data: { items: [row({ id: 'c1', sender_id: 'coach-1', body: 'hi Alice', created_at: at(3), pinned_at: at(4) })] } } : { data: {} }));
    const r = await draw();
    await waitFor(() => expect(r.getByTestId('thread-pinned-bar')).toBeTruthy());
    expect(r.getByTestId('thread-mute-button')).toBeTruthy();
  });
  it('closed (the read says the client blocked me): the closed line, no box and none of the messages', async () => {
    mockHeaders['x-conversation-closed'] = 'blocked_by_them';
    const r = await draw();
    expect(r.getByTestId('space-chat-no-access')).toBeTruthy();
    expect(r.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(r.queryByTestId('space-chat-row-m1')).toBeNull();
  });
});

describe('DM-PARITY-CC-COACH-M: the menu (SafetyMenu, place coach, the coaching routes)', () => {
  it('every community reason maps onto one of the five wire reasons; a wider one keeps its label in details', () => {
    expect(COMMUNITY_WIRE_REASON).toEqual({
      harassment: 'harassment', hate: 'harassment', sexual: 'sexual', violence: 'harassment',
      self_harm: 'self_harm', spam: 'spam', misinformation: 'other', other: 'other',
    });
    expect(communityReportWire('hate')).toEqual({ reason: 'harassment', details: 'Hate speech or discrimination.' });
    expect(communityReportWire('spam')).toEqual({ reason: 'spam' });
    expect(communityReportWire('made-up-new-code')).toEqual({ reason: 'other', details: 'made-up-new-code.' });
  });
  it('Report from the client\'s row goes to POST /messages/report with a wire reason (hate becomes harassment)', async () => {
    await draw();
    const m = menuFor('m1');
    expect(m).toEqual(expect.objectContaining({ place: 'coach', authorUserId: 'client-1', viewerUserId: 'coach-1' }));
    await (m?.transport as { report: (i: object) => Promise<unknown> }).report({ target_type: 'message', target_id: 'm1', reason: 'hate' });
    expect(api.post).toHaveBeenCalledWith('/messages/report', { messageId: 'm1', reason: 'harassment', details: 'Hate speech or discrimination.' });
  });
  it('Block goes to the one shared block list (POST /users/:id/block); the coach may block their own client', async () => {
    await draw();
    const m = menuFor('m1');
    expect(m?.viewerCoachId ?? null).not.toBe('client-1');
    await (m?.transport as { block: (id: string) => Promise<unknown> }).block('client-1');
    expect(api.post).toHaveBeenCalledWith('/users/client-1/block');
  });
  it('my own row: Delete for everyone through the v2 delete, and the row leaves', async () => {
    const r = await draw();
    const m = menuFor('c1');
    expect(m?.onDelete).toEqual(expect.any(Function));
    const tombstone = row({ id: 'c1', sender_id: 'coach-1', body: null, deleted: true, created_at: at(3) });
    api.delete.mockResolvedValue({ data: tombstone }); // the server answers a delete with the row, gone
    mockRows.splice(1, 1, tombstone);
    await act(async () => { await (m?.onDelete as () => Promise<void>)(); });
    await settle();
    expect(api.delete).toHaveBeenCalledWith(`${BASE}/c1`, expect.anything());
    expect(keys(r)).not.toContain('c1');
  });
});
