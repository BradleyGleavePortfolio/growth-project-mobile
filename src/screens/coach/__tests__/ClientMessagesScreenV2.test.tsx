/**
 * Coach thread with the server flag messaging_core_v2 ON (M-MSG-121 2/2).
 * The HTTP layer (services/api default export) is mocked, not
 * messagingV2Api, so each test proves screen -> messagingV2Api -> exact route
 * and body.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, FlatList, Platform } from 'react-native';
import { act, render, fireEvent, waitFor, cleanup } from '@testing-library/react-native';
import ClientMessagesScreen from '../ClientMessagesScreen';
import api from '../../../services/api';
import { featureFlags } from '../../../config/featureFlags';

const originalOS = Platform.OS;
beforeAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
});
afterAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
});

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});

const mockRows: Array<Record<string, unknown>> = [];
const mockGetClientMessages = jest.fn(async (..._a: unknown[]) => ({ data: { messages: mockRows } }));
const mockLegacySend = jest.fn(async (_id: string, body: string) => ({
  data: { id: 'legacy-new', sender_id: 'coach-1', body, created_at: new Date().toISOString() },
}));
const mockLegacyRead = jest.fn(async (..._a: unknown[]) => ({ data: {} }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  coachApi: {
    getClientMessages: (...a: unknown[]) => mockGetClientMessages(...a),
    markClientThreadRead: (...a: unknown[]) => mockLegacyRead(...a),
    sendClientMessage: (...a: unknown[]) => mockLegacySend(...(a as [string, string])),
  },
}));
const mockSubs: Array<{ userId: string; onPing: () => void }> = [];
jest.mock('../../../services/realtime', () => ({
  subscribeToMessages: (userId: string, onPing: () => void) => {
    mockSubs.push({ userId, onPing });
    return () => undefined;
  },
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({
  useBlockedUsersHydration: () => ({ serverHydrationComplete: true }),
}));
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
const mockFocus: { again: () => void } = { again: () => undefined };
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate }),
    useRoute: () => ({ params: { clientId: 'client-1', clientName: 'Alice Smith' } }),
    usePreventRemove: jest.fn(), // rendered outside a navigator
    useFocusEffect: (cb: () => () => void) => {
      const R = require('react');
      mockFocus.again = cb;
      // eslint-disable-next-line react-hooks/exhaustive-deps
      R.useEffect(() => cb(), [cb]);
    },
  };
});

const getMock = api.get as unknown as jest.Mock;
const postMock = api.post as unknown as jest.Mock;
const patchMock = api.patch as unknown as jest.Mock;
const deleteMock = api.delete as unknown as jest.Mock;
const BASE = '/coach/clients/client-1/messages';
const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const axiosErr = (o: Record<string, unknown>) => Object.assign(new Error('request failed'), { isAxiosError: true, ...o });
const row = (o: Record<string, unknown>) => ({ coach_id: 'coach-1', client_id: 'client-1', created_at: recent, ...o });

beforeEach(() => {
  mockRows.length = 0;
  mockRows.push(
    row({ id: 'm1', sender_id: 'client-1', body: 'from the client' }),
    row({ id: 'm2', sender_id: 'coach-1', body: 'from the coach', edited_at: recent }),
    row({ id: 'm3', sender_id: 'client-1', body: null, deleted: true }),
  );
  [getMock, postMock, patchMock, deleteMock, mockLegacySend, mockLegacyRead].forEach((m) => m.mockReset());
  getMock.mockImplementation(async (url: string) => (url === `${BASE}/pins` ? { data: { items: [] } } : { data: {} }));
  postMock.mockResolvedValue({ data: {} });
  mockLegacySend.mockImplementation(async (_id: string, body: string) => ({
    data: { id: 'legacy-new', sender_id: 'coach-1', body, created_at: new Date().toISOString() },
  }));
});

const sentRow = (body: Record<string, unknown>) => ({
  data: row({ id: 'srv-1', sender_id: 'coach-1', body: body.body, client_message_id: body.client_message_id }),
});

describe('ClientMessagesScreen with messaging_core_v2 ON', () => {
  it('the real coach adapter marks each draft and keeps non-drafts unmarked', async () => {
    Object.defineProperty(featureFlags, 'romanDraftMark', { value: true });
    mockRows.push(
      row({ id: 'd1', sender_id: 'coach-1', body: 'First draft', ai_draft_id: 'draft1' }),
      row({ id: 'd2', sender_id: 'coach-1', body: 'Edited draft', ai_draft_id: 'draft2', edited_at: recent }),
      row({ id: 'voice', sender_id: 'coach-1', body: '', ai_draft_id: 'draft3', voice_url: 'voice.m4a' }),
      row({ id: 'deleted', sender_id: 'coach-1', body: null, ai_draft_id: 'draft4', deleted: true }),
    );
    try {
      const u = await render(<ClientMessagesScreen />);
      await waitFor(() => expect(u.getAllByLabelText('Roman helped draft this message. You sent it.')).toHaveLength(2));
      await fireEvent.press(u.getAllByTestId('roman-draft-mark')[0]);
      expect(u.getByLabelText('Drafted by Roman')).toBeTruthy();
    } finally { Object.defineProperty(featureFlags, 'romanDraftMark', { value: false }); }
  });
  it('parity: shared quiet parts retain back, contact, copy and reply cancellation', async () => {
    const u = await render(<ClientMessagesScreen />);
    await u.findByLabelText(/Message: from the client/);
    await fireEvent.press(u.getByLabelText('Go back'));
    expect(mockGoBack).toHaveBeenCalled();
    await fireEvent.press(u.getByLabelText(/contact details/));
    expect(mockNavigate).toHaveBeenCalledWith('ContactView', { contactId: 'client-1', displayName: 'Alice Smith', role: 'client' });
    await fireEvent(u.getByLabelText(/Message: from the client/), 'longPress');
    await fireEvent.press(await waitFor(() => u.getByLabelText('Reply')));
    await fireEvent.press(u.getByLabelText('Cancel reply'));
    expect(u.queryByLabelText('Cancel reply')).toBeNull();
    await fireEvent(u.getByLabelText(/Message: from the client/), 'longPress');
    await fireEvent.press(await waitFor(() => u.getByLabelText('Copy')));
    expect(jest.requireMock('expo-clipboard').setStringAsync).toHaveBeenCalledWith('from the client');
    const put = api.put as jest.Mock;
    put.mockResolvedValue({ data: { muted: true, muted_until: null, pinned: false } });
    await fireEvent.press(u.getByTestId('thread-mute-button'));
    await fireEvent.press(await waitFor(() => u.getByLabelText('Mute for 1 hour')));
    await waitFor(() => expect(put).toHaveBeenCalledWith(`${BASE}/mute`, { duration: '1h' }, expect.anything()));
  });

  it('a client message that arrives while the thread is open is marked read (AUDIT-03-125 U1)', async () => {
    mockSubs.length = 0;
    await render(<ClientMessagesScreen />);
    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`${BASE}/read`, { up_to_message_id: 'm3' }, expect.anything()));
    mockRows.push(row({ id: 'm4', sender_id: 'client-1', body: 'are you there', created_at: new Date().toISOString() }));
    const self = mockSubs.filter((x) => x.userId === 'coach-1').pop();
    expect(self).toBeTruthy();
    // MSGRT: only the coach's own topic, never the client's.
    expect(mockSubs.filter((x) => x.userId !== 'coach-1')).toEqual([]);
    self?.onPing();
    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`${BASE}/read`, { up_to_message_id: 'm4' }, expect.anything()));
  });

  it('REAL-MENDS: the number on Messages is asked for after the server has taken the chat as read, never before', async () => {
    const { onUnreadWanted } = require('../../../navigation/coachInbox');
    const asked = jest.fn();
    onUnreadWanted.add(asked);
    let taken: (v: unknown) => void = () => undefined;
    postMock.mockImplementationOnce(() => new Promise((r) => { taken = r; }));
    await render(<ClientMessagesScreen />);
    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`${BASE}/read`, { up_to_message_id: 'm3' }, expect.anything()));
    expect(asked).not.toHaveBeenCalled();
    await act(async () => taken({ data: {} }));
    expect(asked.mock.calls).toEqual([[true]]);
    onUnreadWanted.delete(asked);
  });

  it('sides from sender_id: client message offers report, own message edit and delete; tombstone, Edited, read-up-to', async () => {
    const { findByLabelText, getByLabelText, queryByLabelText, getByText } = await render(<ClientMessagesScreen />);
    expect(getByText('Message deleted')).toBeTruthy();
    await findByLabelText(/Message: from the coach\. Edited\./);
    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`${BASE}/read`, { up_to_message_id: 'm3' }, expect.anything()));
    expect(mockLegacyRead).not.toHaveBeenCalled();

    await fireEvent(await findByLabelText(/Message: from the client/), 'longPress');
    await waitFor(() => getByLabelText('Report Message'));
    expect(queryByLabelText('Edit')).toBeNull();
    expect(queryByLabelText('Delete for everyone')).toBeNull();
    expect(getByLabelText('Reply')).toBeTruthy();
    await fireEvent.press(getByLabelText('Cancel'));

    await fireEvent(await findByLabelText(/Message: from the coach/), 'longPress');
    await waitFor(() => getByLabelText('Edit'));
    expect(getByLabelText('Delete for everyone')).toBeTruthy();
    expect(queryByLabelText('Report Message')).toBeNull();
  });

  it('send is idempotent: same key in body and Idempotency-Key, reused after a network failure', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url === BASE) throw axiosErr({});
      return { data: {} };
    });
    const { findByLabelText, getByLabelText } = await render(<ClientMessagesScreen />);
    await findByLabelText(/Message: from the client/);
    await fireEvent.changeText(getByLabelText('Message text'), 'see you at 6');
    await fireEvent.press(getByLabelText('Send message'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Message not sent', expect.stringContaining('connection')));
    const first = postMock.mock.calls.find(([u]) => u === BASE)!;
    const key = (first[1] as { client_message_id: string }).client_message_id;
    expect(first[1]).toEqual({ body: 'see you at 6', client_message_id: key });
    expect(first[2]).toMatchObject({ headers: { 'Idempotency-Key': key } });

    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) =>
      url === BASE ? sentRow(body) : { data: {} },
    );
    await fireEvent.press(getByLabelText('Send message'));
    await findByLabelText(/Message: see you at 6/);
    const sends = postMock.mock.calls.filter(([u]) => u === BASE);
    expect((sends[sends.length - 1][1] as { client_message_id: string }).client_message_id).toBe(key);
    expect(mockLegacySend).not.toHaveBeenCalled();
    alertSpy.mockRestore();
  });

  it('edit and delete for everyone hit the v2 routes; delete asks first', async () => {
    patchMock.mockResolvedValue({ data: row({ id: 'm2', sender_id: 'coach-1', body: 'fixed', edited_at: recent }) });
    deleteMock.mockResolvedValue({ data: row({ id: 'm2', sender_id: 'coach-1', body: null, deleted: true }) });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { findByLabelText, getByLabelText } = await render(<ClientMessagesScreen />);

    await fireEvent(await findByLabelText(/Message: from the coach/), 'longPress');
    await fireEvent.press(await waitFor(() => getByLabelText('Edit')));
    await fireEvent.changeText(await waitFor(() => getByLabelText('Edited message text')), 'fixed');
    await fireEvent.press(getByLabelText('Save edit'));
    await waitFor(() => expect(patchMock).toHaveBeenCalledWith(`${BASE}/m2`, { body: 'fixed' }, expect.anything()));

    await fireEvent(await findByLabelText(/Message: from the coach/), 'longPress');
    await fireEvent.press(await waitFor(() => getByLabelText('Delete for everyone')));
    expect(deleteMock).not.toHaveBeenCalled();
    const [title, , buttons] = alertSpy.mock.calls.find(([t]) => t === 'Delete for everyone?')!;
    expect(title).toBe('Delete for everyone?');
    (buttons as Array<{ text: string; onPress?: () => void }>).find((b) => b.text === 'Delete')!.onPress!();
    await waitFor(() => expect(deleteMock).toHaveBeenCalledWith(`${BASE}/m2`, expect.anything()));
    alertSpy.mockRestore();
  });

  it('pins bar shows the pinned message; pin posts to the pin route; reply carries reply_to_id', async () => {
    const pinned = row({ id: 'm1', sender_id: 'client-1', body: 'from the client', pinned_at: recent });
    getMock.mockImplementation(async (url: string) => ({ data: url === `${BASE}/pins` ? { items: [pinned] } : {} }));
    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) =>
      url === BASE ? sentRow(body) : { data: pinned },
    );
    const { findByLabelText, findByTestId, getByLabelText } = await render(<ClientMessagesScreen />);
    expect((await findByTestId('thread-pinned-bar')).props.accessibilityLabel).toMatch(/^Pinned: from the client/);
    await fireEvent(await findByLabelText(/Message: from the client/), 'longPress');
    await fireEvent.press(await waitFor(() => getByLabelText('Pin')));
    await waitFor(() => expect(postMock).toHaveBeenCalledWith(`${BASE}/m1/pin`, undefined, expect.anything()));

    await fireEvent(await findByLabelText(/Message: from the client/), 'longPress');
    await fireEvent.press(await waitFor(() => getByLabelText('Reply')));
    await fireEvent.changeText(getByLabelText('Message text'), 'yes');
    await fireEvent.press(getByLabelText('Send message'));
    const reply = expect.objectContaining({ body: 'yes', reply_to_id: 'm1' });
    await waitFor(() => expect(postMock).toHaveBeenCalledWith(BASE, reply, expect.anything()));
  });

  it('Sol B1 (m#841): a failed send keeps its key with the kept text; closing and opening the chat, then Send, replays it once', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const accepted = new Set<string>(); // the server takes the first send, but its reply is lost
    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url !== BASE) return { data: {} };
      const first = accepted.size === 0;
      accepted.add(body.client_message_id as string);
      if (first) throw axiosErr({});
      return sentRow(body);
    });
    const opened = await render(<ClientMessagesScreen />);
    await opened.findByLabelText(/Message: from the client/);
    await fireEvent.changeText(opened.getByLabelText('Message text'), 'see you at 6');
    await fireEvent.press(opened.getByLabelText('Send message'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledWith('Message not sent', expect.stringContaining('connection')));
    await opened.unmount(); // Back

    const again = await render(<ClientMessagesScreen />); // the chat opens again
    await again.findByLabelText(/Message: from the client/);
    expect(again.getByLabelText('Message text').props.value).toBe('see you at 6');
    await fireEvent.press(again.getByLabelText('Send message'));
    await waitFor(() => expect(postMock.mock.calls.filter(([u]) => u === BASE)).toHaveLength(2));
    expect(alertSpy).toHaveBeenCalledTimes(1);
    await again.findByLabelText(/Message: see you at 6/);
    const keys = postMock.mock.calls.filter(([u]) => u === BASE).map(([, b]) => (b as { client_message_id: string }).client_message_id);
    expect([keys.length, new Set(keys).size, accepted.size]).toEqual([2, 1, 1]); // one message on the server
    expect(again.getByLabelText('Message text').props.value).toBe('');
    await again.unmount();
    const after = await render(<ClientMessagesScreen />); // sent: nothing is kept
    await after.findByLabelText(/Message: from the client/);
    expect(after.getByLabelText('Message text').props.value).toBe('');
    alertSpy.mockRestore();
  });

  it('an edited failed reply is a new message with a new key', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    postMock.mockImplementation(async (url: string) => {
      if (url === BASE) throw axiosErr({});
      return { data: {} };
    });
    const u = await render(<ClientMessagesScreen />);
    await u.findByLabelText(/Message: from the client/);
    await fireEvent.changeText(u.getByLabelText('Message text'), 'see you at 6');
    await fireEvent.press(u.getByLabelText('Send message'));
    await waitFor(() => expect(alertSpy).toHaveBeenCalledTimes(1));
    await fireEvent.changeText(u.getByLabelText('Message text'), 'see you at 7');
    await fireEvent.press(u.getByLabelText('Send message'));
    await waitFor(() => expect(postMock.mock.calls.filter(([url]) => url === BASE)).toHaveLength(2));
    const keys = postMock.mock.calls.filter(([url]) => url === BASE).map(([, b]) => (b as { client_message_id: string }).client_message_id);
    expect(new Set(keys).size).toBe(2);
    await fireEvent.changeText(u.getByLabelText('Message text'), ''); // nothing kept for the next test
    alertSpy.mockRestore();
  });

  it('a 503 messaging.feature_disabled falls back to the legacy thread and keeps the text', async () => {
    postMock.mockImplementation(async (url: string) => {
      if (url === BASE) throw axiosErr({ response: { status: 503, data: { code: 'messaging.feature_disabled' } } });
      return { data: {} };
    });
    const { findByLabelText, getByLabelText, queryByTestId } = await render(<ClientMessagesScreen />);
    await findByLabelText(/Message: from the client/);
    await fireEvent.changeText(getByLabelText('Message text'), 'hello');
    await fireEvent.press(getByLabelText('Send message'));
    await waitFor(() => expect(queryByTestId('thread-mute-button')).toBeNull());
    await fireEvent.press(getByLabelText('Send message'));
    await waitFor(() => expect(mockLegacySend).toHaveBeenCalledWith('client-1', 'hello'));
  });
});

// BLOCK-ALL-M (owner 10-22 "dont even let the banned person type!"; #168-4 op 1: a block closes the coaching chat both ways).
describe('ClientMessagesScreen closed by a block (BLOCK-ALL-M)', () => {
  const { useBlockedUsersStore } = jest.requireActual('../../../store/blockedUsersStore');
  const { closedRefusals } = jest.requireActual('../../../components/messaging/closedRefusal');
  const { queryClient } = jest.requireActual('../../../services/queryClient');
  afterEach(async () => {
    await cleanup(); // unmount first, so no screen reads the inbox again into the cleared cache
    useBlockedUsersStore.setState({ blocked: [] });
    closedRefusals.clear('client-1');
    queryClient.clear();
  });
  const inboxWith = (closed: boolean) => ({
    data: {
      items: [{
        thread_id: 't', kind: 'coach_client', coach_id: 'coach-1', client_id: 'client-1',
        counterpart: { user_id: 'client-1', display_name: 'Alice Smith' }, last_message: null, unread_count: 0,
        muted: false, muted_until: null, pinned: false, blocked_by_me: false, closed, last_activity_at: null,
      }],
      next_cursor: null,
      total_unread: 0,
    },
  });

  // FX-872 (Opus B4, Sol B1): the coach the client blocked never gets a box, not only after a refused send.
  it('the client blocked me: the inbox row says closed, so there is never a box', async () => {
    getMock.mockImplementation(async (url: string) =>
      url.startsWith('/coach/messages/inbox') ? inboxWith(true) : { data: { items: [] } });
    const u = await render(<ClientMessagesScreen />);
    expect(await u.findByTestId('client-messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByLabelText(/Message: from the client/)).toBeNull();
  });

  it('FX-872: a refused send stays closed after leaving and coming back', async () => {
    postMock.mockImplementation(async (url: string) => {
      if (url !== BASE) return { data: {} };
      throw axiosErr({ response: { status: 403, data: { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' } } });
    });
    const first = await render(<ClientMessagesScreen />);
    await first.findByLabelText(/Message: from the client/);
    await fireEvent.changeText(first.getByLabelText('Message text'), 'see you at 6');
    await fireEvent.press(first.getByLabelText('Send message'));
    expect(await first.findByTestId('client-messages-closed')).toBeTruthy();
    await first.unmount();
    const again = await render(<ClientMessagesScreen />);
    expect(await again.findByTestId('client-messages-closed')).toBeTruthy();
    expect(again.queryByLabelText('Message text')).toBeNull();
  });

  it('open: the message box is there and the closed line is not', async () => {
    const u = await render(<ClientMessagesScreen />);
    await u.findByLabelText(/Message: from the client/);
    expect(await u.findByLabelText('Message text')).toBeTruthy(); // once the inbox row answered too
    expect(u.queryByTestId('client-messages-closed')).toBeNull();
  });

  it('FR-872 (Sol B2): a failed first read leaves no box; a retry that answers without the header opens it', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    getMock.mockImplementation(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } })); // inbox empty
    mockGetClientMessages.mockRejectedValueOnce(new Error('offline'));
    const u = await render(<ClientMessagesScreen />);
    const retry = await u.findByText('Could not load messages. Pull to retry.');
    expect(u.queryByLabelText('Message text')).toBeNull();
    await fireEvent.press(retry);
    expect(await u.findByLabelText('Message text')).toBeTruthy();
    spy.mockRestore();
  });

  it('FR-872 (Sol B5): an edit sheet already open goes when a read says the client blocked me; nothing to save', async () => {
    const u = await render(<ClientMessagesScreen />);
    await fireEvent(await u.findByLabelText(/Message: from the coach/), 'longPress');
    await fireEvent.press(await waitFor(() => u.getByLabelText('Edit')));
    expect(u.getByLabelText('Edited message text')).toBeTruthy();
    mockGetClientMessages.mockResolvedValueOnce({ data: { messages: [] }, headers: { 'x-conversation-closed': 'blocked_by_them' } } as never);
    await act(async () => mockSubs[mockSubs.length - 1].onPing());
    expect(await u.findByTestId('client-messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Edited message text')).toBeNull();
    expect(u.queryByLabelText('Save edit')).toBeNull();
  });

  it('I blocked this client: no message box, only the closed line; an unblock opens it again', async () => {
    useBlockedUsersStore.setState({ blocked: [{ id: 'client-1', displayName: 'Alice', blockedAt: recent }] });
    const u = await render(<ClientMessagesScreen />);
    expect(await u.findByTestId('client-messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    await act(async () => useBlockedUsersStore.setState({ blocked: [] }));
    expect(u.getByLabelText('Message text')).toBeTruthy();
  });

  it('the client blocked me (server 403 BLOCKED on send): closed at once, no "Message not sent" box', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    postMock.mockImplementation(async (url: string) => {
      if (url !== BASE) return { data: {} };
      throw axiosErr({ response: { status: 403, data: { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' } } });
    });
    const u = await render(<ClientMessagesScreen />);
    await u.findByLabelText(/Message: from the client/);
    await fireEvent.changeText(u.getByLabelText('Message text'), 'see you at 6');
    await fireEvent.press(u.getByLabelText('Send message'));
    expect(await u.findByTestId('client-messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(alertSpy).not.toHaveBeenCalledWith('Message not sent', expect.anything());
  });

  // BLOCK-TELL #169-5 CLOSED-LINE: the line says who closed it, naming the client as the coach sees them. A blocked chat is
  // in neither list (owner 10-23 "Dissapear"), so the side comes from my block list or the refused send.
  it('the thread read says x-conversation-closed: blocked_by_them -> "Alice Smith has blocked you" before any send', async () => {
    mockGetClientMessages.mockImplementationOnce(async () => ({ data: { messages: [] }, headers: { 'x-conversation-closed': 'blocked_by_them' } }) as never);
    const u = await render(<ClientMessagesScreen />);
    expect(await u.findByText('Alice Smith has blocked you')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
  });

  it('I blocked this client: "You blocked them. Unblock in Settings" before any send, no "start a conversation"', async () => {
    useBlockedUsersStore.setState({ blocked: [{ id: 'client-1', displayName: 'Alice', blockedAt: recent }] });
    mockRows.length = 0;
    const u = await render(<ClientMessagesScreen />);
    expect(await u.findByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByText('Start a conversation with Alice')).toBeNull();
  });

  it('the client blocked me: the refused send says "Alice Smith has blocked you"', async () => {
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    postMock.mockImplementation(async (url: string) => {
      if (url !== BASE) return { data: {} };
      throw axiosErr({ response: { status: 403, data: { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' } } });
    });
    const u = await render(<ClientMessagesScreen />);
    await u.findByLabelText(/Message: from the client/);
    await fireEvent.changeText(u.getByLabelText('Message text'), 'see you at 6');
    await fireEvent.press(u.getByLabelText('Send message'));
    expect(await u.findByText('Alice Smith has blocked you')).toBeTruthy();
    expect(u.queryByText(/Unblock/)).toBeNull();
    alertSpy.mockRestore();
  });
});

describe('KEYBOARD-COACH-M: the newest message stays in view when the keyboard shortens the chat', () => {
  const event = { endCoordinates: { screenX: 0, screenY: 504, width: 360, height: 296 }, duration: 0, easing: 'keyboard' };
  afterEach(async () => {
    await act(async () => { DeviceEventEmitter.emit('keyboardDidHide', event); });
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
  });

  it.each(['android', 'ios'] as const)('%s: a reader at the bottom keeps it, one who scrolled up is left alone, and coming back to the bottom follows again', async (os) => {
    Object.defineProperty(Platform, 'OS', { configurable: true, get: () => os });
    const u = await render(<ClientMessagesScreen />);
    let list = (await u.findAllByLabelText(/Message: from the client/))[0].parent!;
    while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
    const toEnd = jest.fn(); // the list's own way to its end, or the phone's
    jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(toEnd);
    jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: toEnd } as never);
    /** 1,400 of messages in a list 560 tall, 264 over the keyboard; `y` is how far it is scrolled. */
    const scrollTo = (y: number, height = 560) => fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: 1400 }, layoutMeasurement: { width: 360, height } } });
    const keyboardUp = async () => {
      toEnd.mockClear();
      await fireEvent(list, 'layout', { nativeEvent: { layout: { x: 0, y: 0, width: 360, height: 264 } } });
      const shortened = toEnd.mock.calls.length;
      await act(async () => { DeviceEventEmitter.emit('keyboardDidShow', event); });
      return [shortened, toEnd.mock.calls.length - shortened];
    };
    const follows = [1, os === 'ios' ? 1 : 0]; // as it gets shorter, and on an iPhone once its own animation is over
    await scrollTo(840);
    expect(await keyboardUp()).toEqual(follows);
    expect(toEnd).toHaveBeenLastCalledWith({ animated: false }); // no slide over the messages
    await scrollTo(832, 264); // the shorter list moves by a few points on its own: the reader did not go up
    expect(await keyboardUp()).toEqual(follows);
    await scrollTo(300, 264);
    expect(await keyboardUp()).toEqual([0, 0]);
    await scrollTo(830);
    expect(await keyboardUp()).toEqual(follows);
  });
});

describe('KEYBOARD-COACH-2-M: a chat keeps the reader\'s place', () => {
  afterEach(() => { jest.restoreAllMocks(); });
  /** `n` messages from the other side, the newest `days` days old. */
  const many = (name: string, n: number, days: number) => Array.from({ length: n }, (_, i) =>
    row({ id: `${name}-${i}`, sender_id: 'client-1', body: `${name} ${i}`, created_at: new Date(Date.now() - days * 86_400_000 - (n - i) * 60_000).toISOString() }));
  const chat = async (first: RegExp = /Message: from the client/) => {
    const u = await render(<ClientMessagesScreen />);
    let list = (await u.findAllByLabelText(first))[0].parent!;
    while (!/ScrollView$/.test(String(list.type))) list = list.parent!;
    const toEnd = jest.fn(); // the list's own way to its end, or the phone's
    jest.spyOn(FlatList.prototype, 'scrollToEnd').mockImplementation(toEnd);
    jest.spyOn(FlatList.prototype, 'getNativeScrollRef').mockReturnValue({ scrollToEnd: toEnd } as never);
    /** The page is `y` down a list 560 tall with 1,400 of messages. */
    const at = (y: number, content = 1400) => fireEvent.scroll(list, { nativeEvent: { contentOffset: { x: 0, y }, contentSize: { width: 360, height: content }, layoutMeasurement: { width: 360, height: 560 } } });
    /** The messages get this tall: how many times the page goes to the newest. */
    const longer = async (content: number) => { toEnd.mockClear(); await fireEvent(list, 'contentSizeChange', 360, content); return toEnd.mock.calls.length; };
    return { u, list, toEnd, at, longer };
  };

  it('a message arrives: a reader at the bottom follows it, one who scrolled up stays, and one who came back follows again', async () => {
    const { toEnd, at, longer } = await chat();
    await at(840);
    expect(await longer(1460)).toBe(1);
    expect(toEnd).toHaveBeenLastCalledWith({ animated: false });
    await at(900, 1460);
    await at(300, 1460);
    expect(await longer(1520)).toBe(0);
    await at(950, 1520);
    expect(await longer(1580)).toBe(1);
  });

  it('the page stops short of the newest on its own, with the last rows not measured yet: it goes on, until the reader moves it up', async () => {
    const { at, longer } = await chat();
    await at(840);
    expect(await longer(2400)).toBe(1);
    await at(700, 2400);
    expect(await longer(2500)).toBe(1);
    await at(650, 2500);
    await at(600, 2500);
    expect(await longer(2600)).toBe(0);
  });

  it('Load older messages: the page does not go to the newest, and the list keeps the message the reader was on in place', async () => {
    const [rows, older] = [many('m', 100, 2), many('old', 3, 200)];
    mockRows.length = 0;
    mockRows.push(...rows);
    const { u, list, at, longer } = await chat(/Message: m 0\b/);
    await at(840);
    await at(0);
    // The phone keeps the first message in view where it is; React Native counts the Load older row over the messages.
    expect(list.props.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
    mockGetClientMessages.mockResolvedValueOnce({ data: { messages: older } });
    await fireEvent.press(u.getByLabelText('Load older messages'));
    await u.findByLabelText(/Message: old 0/);
    expect(await longer(1700)).toBe(0);
  });

  it.each([['', false], [', without a slide when motion is reduced', true]])("the reader's own message goes to the bottom, also from further up%s", async (_name, reduced) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
    const { u, toEnd, at, longer } = await chat();
    await at(840);
    await at(300);
    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) => (url === BASE ? sentRow(body) : { data: {} }));
    await fireEvent.changeText(u.getByLabelText('Message text'), 'on my way');
    toEnd.mockClear();
    await fireEvent.press(u.getByLabelText('Send message'));
    await u.findByLabelText(/Message: on my way/);
    await waitFor(() => expect(toEnd).toHaveBeenCalledWith({ animated: !reduced }));
    expect(await longer(1460)).toBe(1);
  });

  it('back from another page: the older messages already loaded are still there', async () => {
    const [rows, older] = [many('m', 100, 2), many('old', 3, 200)];
    mockRows.length = 0;
    mockRows.push(...rows);
    const { u } = await chat(/Message: m 0\b/);
    mockGetClientMessages.mockResolvedValueOnce({ data: { messages: older } });
    await fireEvent.press(u.getByLabelText('Load older messages'));
    await u.findByLabelText(/Message: old 0/);
    const reads = mockGetClientMessages.mock.calls.length;
    await act(async () => { mockFocus.again(); });
    await waitFor(() => expect(mockGetClientMessages.mock.calls.length).toBeGreaterThan(reads));
    await act(async () => undefined);
    expect(u.getByLabelText(/Message: old 0/)).toBeTruthy();
  });
});
