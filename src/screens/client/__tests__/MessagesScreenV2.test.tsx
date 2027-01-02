/**
 * Client thread with the server flag messaging_core_v2 ON (M-MSG-121 2/2):
 * bubble side from sender_id, idempotent send with a kept key on failure,
 * server reply quote, read up to the newest coach message, thread mute.
 * The HTTP layer is mocked (services/api), not messagingV2Api.
 */
import React from 'react';
import { AccessibilityInfo, Alert, DeviceEventEmitter, FlatList, Platform, StyleSheet, Text } from 'react-native';
import { act, fireEvent, render, waitFor, cleanup } from '@testing-library/react-native';
import api from '../../../services/api';
import * as Clipboard from 'expo-clipboard';

const originalOS = Platform.OS;
beforeAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' });
});
afterAll(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => originalOS });
});
afterEach(() => jest.restoreAllMocks());

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../storage/mmkv', () => {
  const store = { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined };
  return { prefsStorage: store, cacheStorage: store };
});
const mockList = jest.fn();
/** GET /v1/clients/me/coach, as the server sends it (backend src/packages/packages.controller.ts, coachProfile). */
const mockCoachGet = jest.fn();
const mockGet = jest.fn(); // every other GET
const mockLegacySend = jest.fn();
const mockLegacyRead = jest.fn(async () => ({ data: {} }));
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (url: string, ...a: unknown[]) => (url === '/v1/clients/me/coach' ? mockCoachGet() : mockGet(url, ...a)), post: jest.fn(), put: jest.fn(), patch: jest.fn(), delete: jest.fn() },
  messagesApi: {
    list: (...a: unknown[]) => mockList(...a),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: (...a: unknown[]) => mockLegacySend(...a),
    markRead: () => mockLegacyRead(),
  },
  // The health profile's row alone, with no coach in it (backend src/profile/profile.service.ts, getProfile).
  profileApi: { get: async () => ({ data: { user_id: 'client-1' } }) },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: true } }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({
  ...jest.requireActual('../../../hooks/useBlockedUsersHydration'), // the chat reads the list itself when the server says another thing
  useBlockedUsersHydration: () => ({ serverHydrationComplete: true }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
const mockNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useRoute: () => ({ key: 'messages', name: 'Messages', params: undefined }),
    useNavigation: () => ({ goBack: mockGoBack, navigate: mockNavigate, getParent: () => ({ navigate: jest.fn() }) }),
    useFocusEffect: (cb: () => void | (() => void)) => {
      const R = jest.requireActual('react');
      R.useEffect(() => cb(), [cb]);
    },
  };
});

import MessagesScreen from '../MessagesScreen';
import { featureFlags } from '../../../config/featureFlags';

const getMock = mockGet;
/** The coach as the server sends one. */
const coach = (name: string) => ({ data: { id: 'coach-9', name, avatar_url: null } });
const postMock = api.post as unknown as jest.Mock;
const putMock = api.put as unknown as jest.Mock;
const recent = new Date(Date.now() - 60 * 60 * 1000).toISOString();
const row = (o: Record<string, unknown>) => ({ coach_id: 'coach-9', client_id: 'client-1', created_at: recent, ...o });
const axiosErr = (o: Record<string, unknown>) => Object.assign(new Error('request failed'), { isAxiosError: true, ...o });
const inboxRow = { thread_id: 't', kind: 'coach_client', coach_id: 'coach-9', client_id: 'client-1', last_message: null };
const inbox = (muted: boolean) => ({
  data: {
    items: [{ ...inboxRow, counterpart: { user_id: 'coach-9', display_name: 'Coach Nine' }, unread_count: 0, muted, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: recent }],
    next_cursor: null,
    total_unread: 0,
  },
});

beforeEach(() => {
  // Pins EXPO_PUBLIC_FF_C3_STYLE_B off: this file is main's thread; Style B has MessagesScreenStyleB.test.tsx.
  jest.replaceProperty(featureFlags, 'c3StyleB', false);
  jest.clearAllMocks();
  mockCoachGet.mockRejectedValue(new Error('Network Error')); // no name, unless a test sends one
  mockList.mockResolvedValue({
    data: {
      messages: [
        row({ id: 'm1', sender_id: 'coach-9', body: 'from the coach' }),
        row({
          id: 'm2',
          sender_id: 'client-1',
          body: 'answer',
          reply_to_id: 'm0',
          reply_to: { id: 'm0', sender_id: 'coach-9', kind: 'deleted', preview: '' },
        }),
      ],
    },
  });
  getMock.mockImplementation(async (url: string) => {
    if (url === '/messages/pins') return { data: { items: [] } };
    if (url === '/messages/inbox') return inbox(false);
    return { data: {} };
  });
  postMock.mockResolvedValue({ data: {} });
});

describe('client MessagesScreen with messaging_core_v2 ON', () => {
  it('the real client adapter marks each drafted coach message, not typed, voice or deleted rows', async () => {
    Object.defineProperty(featureFlags, 'romanDraftMark', { value: true });
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    mockList.mockResolvedValue({ data: [
      row({ id: 'draft1', sender_id: 'coach-9', body: 'First draft', ai_draft_id: 'd1' }),
      row({ id: 'draft2', sender_id: 'coach-9', body: 'Edited draft', ai_draft_id: 'd2', edited_at: recent }),
      row({ id: 'typed', sender_id: 'coach-9', body: 'Typed' }),
      row({ id: 'voice', sender_id: 'coach-9', body: '', ai_draft_id: 'd3', voice_url: 'voice.m4a' }),
      row({ id: 'deleted', sender_id: 'coach-9', body: null, ai_draft_id: 'd4', deleted: true }),
    ] });
    try {
      const u = await render(<MessagesScreen />);
      await waitFor(() => expect(u.getAllByLabelText('Roman helped draft this message. Sam sent it.')).toHaveLength(2));
      await fireEvent.press(u.getAllByTestId('roman-draft-mark')[0]);
      expect(u.getByLabelText('Drafted by Roman')).toBeTruthy();
      expect(u.queryByText('Drafted with Roman')).toBeNull();
    } finally { Object.defineProperty(featureFlags, 'romanDraftMark', { value: false }); }
  });
  it('groups timestamps without hiding Edited, and names never imply online presence', async () => {
    mockCoachGet.mockResolvedValueOnce(coach('Coach Nine'));
    mockList.mockResolvedValue({ data: [
      row({ id: 'a', sender_id: 'coach-9', body: 'first', edited_at: recent }),
      row({ id: 'b', sender_id: 'coach-9', body: 'second' }),
      row({ id: 'c', sender_id: 'client-1', body: 'third', read_at: recent }),
    ] });
    const u = await render(<MessagesScreen />);
    await u.findByLabelText(/Message: second/);
    const time = new Date(recent).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    expect(u.getAllByText(time)).toHaveLength(2);
    expect(u.getByText('Edited')).toBeTruthy();
    expect(u.getByText('Read')).toBeTruthy();
    const contact = await u.findByLabelText('View Coach Nine contact details');
    expect(React.Children.toArray(contact.props.children)[0]).toHaveProperty('type', Text);
    expect(StyleSheet.flatten(u.getByLabelText('Send message').props.style)).toMatchObject({ width: 44, height: 44 });
  });

  it('parity: back, contact, copy, reply/cancel, report/close and send remain reachable', async () => {
    mockCoachGet.mockResolvedValueOnce(coach('Coach Nine'));
    const u = await render(<MessagesScreen />);
    await fireEvent.press(await u.findByLabelText('View Coach Nine contact details'));
    expect(mockNavigate).toHaveBeenCalledWith('ContactView', { contactId: 'coach-9', displayName: 'Coach Nine', role: 'coach' });
    await fireEvent.press(u.getByLabelText('Go back'));
    expect(mockGoBack).toHaveBeenCalled();
    const menu = async (label: string) => {
      await fireEvent(u.getByLabelText(/Message: from the coach/), 'longPress');
      await fireEvent.press(await waitFor(() => u.getByLabelText(label)));
    };
    await menu('Copy');
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('from the coach'));
    await menu('Reply');
    await fireEvent.press(u.getByLabelText('Cancel reply'));
    await menu('Report Message');
    await fireEvent.press(u.getByLabelText('Close report sheet'));
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    await menu('Report Message');
    await fireEvent.press(u.getByLabelText('Spam'));
    await fireEvent.press(u.getByLabelText('Submit report'));
    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/messages/report', { messageId: 'm1', reason: 'spam', details: undefined }));
    expect(spy).toHaveBeenCalledWith('Reported', 'Your report has been submitted.');
    spy.mockRestore();
    await menu('Reply');
    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) => ({ data: url === '/messages'
      ? row({ id: 'new', sender_id: 'client-1', body: body.body }) : {} }));
    await fireEvent.changeText(u.getByLabelText('Message text'), 'reply');
    await fireEvent.press(u.getByLabelText('Send message'));
    await waitFor(() => expect(postMock).toHaveBeenCalledWith('/messages', expect.objectContaining({ body: 'reply', reply_to_id: 'm1' }), expect.anything()));
  });

  it('load errors offer an honest retry, not a contradictory empty conversation', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockList.mockRejectedValue(new Error('offline'));
    const u = await render(<MessagesScreen />);
    await u.findByLabelText('Retry loading messages');
    expect(u.queryByText('Start a conversation with your coach')).toBeNull();
    mockList.mockResolvedValue({ data: [] });
    await fireEvent.press(u.getByLabelText('Retry loading messages'));
    await u.findByText('Start a conversation with your coach');
    spy.mockRestore();
  });

  it('parity: pins, load older, edit/save/cancel and delete confirmation retain their handlers', async () => {
    const own = row({ id: 'own', sender_id: 'client-1', body: 'own text', pinned_at: recent });
    mockList.mockResolvedValue({ data: Array.from({ length: 100 }, (_, i) => i === 0 ? own : { ...own, id: `older-${i}`, body: 'history' }) });
    getMock.mockImplementation(async (url: string) => ({ data: url === '/messages/pins' ? { items: [own] } : {} }));
    const patch = api.patch as jest.Mock;
    patch.mockResolvedValue({ data: { ...own, body: 'edited', edited_at: recent } });
    const del = api.delete as jest.Mock;
    del.mockResolvedValue({ data: { ...own, body: null, deleted: true } });
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const u = await render(<MessagesScreen />);
    await fireEvent.press(await u.findByTestId('thread-pinned-bar'));
    await fireEvent.press(u.getByLabelText('Load older messages'));
    await waitFor(() => expect(mockList).toHaveBeenCalledWith({ before: recent, limit: 100 }));
    const menu = async (label: string) => {
      await fireEvent(u.getByLabelText(/Message: own text/), 'longPress');
      await fireEvent.press(await waitFor(() => u.getByLabelText(label)));
    };
    await menu('Edit');
    await fireEvent.press(u.getByLabelText('Cancel editing'));
    await menu('Edit');
    // SPEAK-13: VoiceOver goes into nothing that is spoken as one element.
    for (let up = u.getByLabelText('Save edit').parent; up; up = up.parent) expect(up.props.accessible).not.toBe(true);
    await fireEvent.changeText(u.getByLabelText('Edited message text'), 'edited');
    await fireEvent.press(u.getByLabelText('Save edit'));
    await waitFor(() => expect(patch).toHaveBeenCalledWith('/messages/own', { body: 'edited' }, expect.anything()));
    await menu('Unpin');
    await waitFor(() => expect(del).toHaveBeenCalledWith('/messages/own/pin', expect.anything()));
    del.mockClear();
    await menu('Delete for everyone');
    expect(del).not.toHaveBeenCalled();
    expect(spy).toHaveBeenCalledWith('Delete for everyone?', expect.any(String), expect.any(Array));
    await act(async () => spy.mock.calls.find(([title]) => title === 'Delete for everyone?')?.[2]?.find((b) => b.text === 'Delete')?.onPress?.());
    await waitFor(() => expect(del).toHaveBeenCalledWith('/messages/own', expect.anything()));
    spy.mockRestore();
  });

  it('coach message is the coach side even without sender_role; read goes up to it; server quote renders', async () => {
    const utils = await render(<MessagesScreen />);
    await utils.findByLabelText(/Message: from the coach/);
    // The quoted message was deleted: the quote says so instead of a stale body.
    expect(utils.getByText('Message deleted')).toBeTruthy();
    await waitFor(() =>
      expect(postMock).toHaveBeenCalledWith('/messages/read', { up_to_message_id: 'm1' }, expect.anything()),
    );
    expect(mockLegacyRead).not.toHaveBeenCalled();
    // Coach message: report offered, edit not offered.
    await fireEvent(utils.getByLabelText(/Message: from the coach/), 'longPress');
    await waitFor(() => utils.getByLabelText('Report Message'));
    expect(utils.queryByLabelText('Edit')).toBeNull();
    await fireEvent.press(utils.getByLabelText('Cancel'));
    // Header bell: not muted, so no Unmute; a duration goes to PUT /messages/mute.
    putMock.mockResolvedValue({ data: { muted: true, muted_until: null, pinned: false } });
    await fireEvent.press(await utils.findByTestId('thread-mute-button'));
    expect(utils.queryByLabelText('Unmute')).toBeNull();
    await fireEvent.press(await waitFor(() => utils.getByLabelText('Mute for 8 hours')));
    await waitFor(() => expect(putMock).toHaveBeenCalledWith('/messages/mute', { duration: '8h' }, expect.anything()));
    await fireEvent.press(utils.getByTestId('thread-mute-button'));
    await fireEvent.press(await waitFor(() => utils.getByLabelText('Unmute')));
    await waitFor(() => expect(putMock).toHaveBeenCalledWith('/messages/mute', { duration: 'off' }, expect.anything()));
  });

  it('a failed send stays as "Not sent" with its key; Send again replays the same key, no duplicate', async () => {
    let fail = true;
    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url !== '/messages') return { data: {} };
      if (fail) throw axiosErr({});
      return { data: row({ id: 'srv-1', sender_id: 'client-1', body: body.body, client_message_id: body.client_message_id }) };
    });
    const utils = await render(<MessagesScreen />);
    await utils.findByLabelText(/Message: from the coach/);
    await fireEvent.changeText(utils.getByLabelText('Message text'), 'running late');
    await fireEvent.press(utils.getByLabelText('Send message'));
    expect(await utils.findByText('Not sent. Long press to send again')).toBeTruthy();
    // C3B-THREAD: c3StyleB is off by default, so main's thread is unchanged.
    expect(featureFlags.c3StyleB).toBe(false);
    expect(utils.queryByText('Not sent. Tap to send again')).toBeNull();
    expect(utils.queryByTestId('c3b-header')).toBeNull();
    const first = postMock.mock.calls.find(([u]) => u === '/messages')!;
    const key = (first[1] as { client_message_id: string }).client_message_id;
    expect(first[2]).toMatchObject({ headers: { 'Idempotency-Key': key } });

    fail = false;
    await fireEvent(utils.getByLabelText(/Message: running late/), 'longPress');
    await fireEvent.press(await waitFor(() => utils.getByLabelText('Send again')));
    await waitFor(() => expect(utils.queryByText('Not sent. Long press to send again')).toBeNull());
    const sends = postMock.mock.calls.filter(([u]) => u === '/messages');
    expect(sends).toHaveLength(2);
    expect((sends[1][1] as { client_message_id: string }).client_message_id).toBe(key);
    expect(utils.getAllByLabelText(/Message: running late/)).toHaveLength(1);
    expect(mockLegacySend).not.toHaveBeenCalled();
  });
});

// BLOCK-ALL-M (owner 10-22 "dont even let the banned person type!"; #168-4 op 1: a block closes the coaching chat both ways).
describe('client MessagesScreen closed by a block (BLOCK-ALL-M)', () => {
  const { useBlockedUsersStore } = jest.requireActual('../../../store/blockedUsersStore');
  const { closedRefusals } = jest.requireActual('../../../components/messaging/closedRefusal');
  const { queryClient } = jest.requireActual('../../../services/queryClient');
  /** A block of the coach, as the server says it: the send is refused, and from then on the thread read is closed. */
  const refusesASend = () => postMock.mockImplementation(async (url: string) => {
    if (url !== '/messages') return { data: {} };
    mockList.mockResolvedValue({ data: [], headers: { 'x-conversation-closed': 'blocked_by_them' } });
    throw axiosErr({ response: { status: 403, data: { error: 'BLOCKED', message: 'Messages cannot be sent to blocked users' } } });
  });
  /** My block, as the server has it too (GET /users/blocks, backend src/messages-safety/messages-safety.service.ts). */
  const iBlockedMyCoach = () => {
    useBlockedUsersStore.setState({ blocked: [{ id: 'coach-9', displayName: 'Sam', blockedAt: recent }] });
    getMock.mockImplementation(async (url: string) => {
      if (url === '/users/blocks') return { data: [{ blockedId: 'coach-9', displayName: 'Sam', blockedAt: recent }] };
      return url === '/messages/inbox' ? inbox(false) : { data: { items: [] } };
    });
  };
  afterEach(async () => {
    await cleanup(); // unmount first, so no screen reads the inbox again into the cleared cache
    useBlockedUsersStore.setState({ blocked: [], userId: null });
    closedRefusals.clear('coach-9');
    queryClient.clear();
  });

  // FX-872 (Opus B4, Sol B1): the person blocked learns it from the inbox row, before they type anything.
  it('my coach blocked me: the inbox row says closed, so there is never a box and no message text', async () => {
    getMock.mockImplementation(async (url: string) => {
      if (url === '/messages/inbox') {
        const r = inbox(false);
        return { data: { ...r.data, items: r.data.items.map((i) => ({ ...i, closed: true })) } };
      }
      return { data: { items: [] } };
    });
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    expect(await u.findByTestId('messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByLabelText(/Message: from the coach/)).toBeNull();
  });

  it('FR-872 (Opus C3): closed by the header with an empty thread shows no Start a conversation invite', async () => {
    getMock.mockImplementation(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } }));
    mockList.mockResolvedValue({ data: [], headers: { 'x-conversation-closed': 'blocked_by_them' } });
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    expect(await u.findByTestId('messages-closed')).toBeTruthy();
    expect(u.queryByText('Start a conversation with your coach')).toBeNull();
  });

  it('FR-872 (Opus C3) control: open with an empty thread shows the invite', async () => {
    getMock.mockImplementation(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } }));
    mockList.mockResolvedValue({ data: [], headers: {} });
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    expect(await u.findByText('Start a conversation with your coach')).toBeTruthy();
  });

  it('FX-872 (b#1141 CONTRACT 6370968268): the inbox is empty and the thread read carries x-conversation-closed: closed, no box', async () => {
    getMock.mockImplementation(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } }));
    mockList.mockResolvedValueOnce({ data: [], headers: { 'x-conversation-closed': 'blocked_by_them' } });
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    expect(await u.findByTestId('messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
  });

  it('FX-872: nothing to type until the server answered (the inbox read is still out)', async () => {
    getMock.mockImplementation(async (url: string) => (url === '/messages/inbox' ? new Promise(() => undefined) : { data: { items: [] } }));
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    await waitFor(() => expect(mockList).toHaveBeenCalled());
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByLabelText('Send message')).toBeNull();
  });

  it('open: the message box is there and the closed line is not', async () => {
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    await u.findByLabelText(/Message: from the coach/);
    expect(await u.findByLabelText('Message text')).toBeTruthy(); // once the inbox row answered too
    expect(u.queryByTestId('messages-closed')).toBeNull();
  });

  it('FR-872 (Sol B2): a failed first read leaves no box; a retry that answers without the header opens it', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    getMock.mockImplementation(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } })); // inbox empty
    mockList.mockRejectedValueOnce(new Error('offline'));
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    await u.findByLabelText('Retry loading messages');
    expect(u.queryByLabelText('Message text')).toBeNull();
    await fireEvent.press(u.getByLabelText('Retry loading messages'));
    expect(await u.findByLabelText('Message text')).toBeTruthy();
  });

  it('FR-872 (Sol B5): an edit sheet already open goes when the chat closes; nothing left to save', async () => {
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    await fireEvent(await u.findByLabelText(/Message: answer/), 'longPress');
    await fireEvent.press(await waitFor(() => u.getByLabelText('Edit')));
    expect(u.getByLabelText('Edited message text')).toBeTruthy();
    await act(async () => useBlockedUsersStore.setState({ blocked: [{ id: 'coach-9', displayName: 'Sam', blockedAt: recent }] }));
    expect(u.queryByLabelText('Edited message text')).toBeNull();
    expect(u.queryByLabelText('Save edit')).toBeNull();
  });

  it('I blocked my coach: no message box, only the closed line; an unblock opens it again', async () => {
    iBlockedMyCoach();
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    expect(await u.findByTestId('messages-closed')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByLabelText('Send message')).toBeNull();
    getMock.mockImplementation(async (url: string) => (url === '/messages/inbox' ? inbox(false) : { data: { items: [] } })); // lifted on the server too
    await act(async () => useBlockedUsersStore.setState({ blocked: [], userId: 'client-1' })); // the list has its person, as the app loads it
    expect(await u.findByLabelText('Message text')).toBeTruthy(); // once the server has said open to a read asked for after it
    expect(u.queryByTestId('messages-closed')).toBeNull();
  });

  it('my coach blocked me (server 403 BLOCKED on send): closed at once, nothing sent twice, no "Not sent" bubble', async () => {
    refusesASend();
    const u = await render(<MessagesScreen />);
    await u.findByLabelText(/Message: from the coach/);
    await fireEvent.changeText(u.getByLabelText('Message text'), 'running late');
    await fireEvent.press(u.getByLabelText('Send message'));
    expect(await u.findByTestId('messages-closed')).toBeTruthy();
    expect(u.getByText('This conversation is closed')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByText('Not sent. Long press to send again')).toBeNull();
    expect(postMock.mock.calls.filter(([url]) => url === '/messages')).toHaveLength(1);
  });

  // BLOCK-TELL #169-5 CLOSED-LINE: the line says who closed it. A blocked chat is in neither list (owner 10-23
  // "Dissapear"), so the side comes from my block list or the refused send.
  it.each([
    ['blocked_by_them', 'Sam has blocked you'],
    ['blocked_by_you', 'You blocked them. Unblock in Settings'], // e.g. blocked on another device, not in this list yet
  ])('the thread read says x-conversation-closed: %s -> "%s" before any send (b#1141 CONTRACT 6370968268)', async (side, line) => {
    getMock.mockImplementation(async () => ({ data: { items: [], next_cursor: null, total_unread: 0 } }));
    mockList.mockResolvedValueOnce({ data: [], headers: { 'x-conversation-closed': side } });
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    const u = await render(<MessagesScreen />);
    expect(await u.findByLabelText(line)).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
  });

  it('I blocked my coach: "You blocked them. Unblock in Settings" before any send, no "start a conversation"', async () => {
    iBlockedMyCoach();
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    mockList.mockResolvedValue({ data: { messages: [] } });
    const u = await render(<MessagesScreen />);
    expect(await u.findByLabelText('You blocked them. Unblock in Settings')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByText('Start a conversation with your coach')).toBeNull();
  });

  it('my coach blocked me: the refused send says "Sam has blocked you" (the name on this screen)', async () => {
    mockCoachGet.mockResolvedValueOnce(coach('Sam'));
    refusesASend();
    const u = await render(<MessagesScreen />);
    await u.findByLabelText(/Message: from the coach/);
    await fireEvent.changeText(u.getByLabelText('Message text'), 'running late');
    await fireEvent.press(u.getByLabelText('Send message'));
    expect(await u.findByText('Sam has blocked you')).toBeTruthy();
    expect(u.queryByLabelText('Message text')).toBeNull();
    expect(u.queryByText(/Unblock/)).toBeNull();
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
    const u = await render(<MessagesScreen />);
    let list = (await u.findAllByLabelText(/Message: from the coach/))[0].parent!;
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
    row({ id: `${name}-${i}`, sender_id: 'coach-9', body: `${name} ${i}`, created_at: new Date(Date.now() - days * 86_400_000 - (n - i) * 60_000).toISOString() }));
  const chat = async (first: RegExp = /Message: from the coach/) => {
    const u = await render(<MessagesScreen />);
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
    mockList.mockResolvedValue({ data: { messages: rows } });
    const { u, list, at, longer } = await chat(/Message: m 0\b/);
    await at(840);
    await at(0);
    // The phone keeps the first message in view where it is; React Native counts the Load older row over the messages.
    expect(list.props.maintainVisibleContentPosition).toEqual({ minIndexForVisible: 1 });
    mockList.mockResolvedValueOnce({ data: { messages: older } });
    await fireEvent.press(u.getByLabelText('Load older messages'));
    await u.findByLabelText(/Message: old 0/);
    expect(await longer(1700)).toBe(0);
  });

  it.each([['', false], [', without a slide when motion is reduced', true]])("the reader's own message goes to the bottom, also from further up%s", async (_name, reduced) => {
    jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(reduced);
    const { u, toEnd, at, longer } = await chat();
    await at(840);
    await at(300);
    postMock.mockImplementation(async (url: string, body: Record<string, unknown>) => (url === '/messages' ? { data: row({ id: 'srv-1', sender_id: 'client-1', body: body.body, client_message_id: body.client_message_id }) } : { data: {} }));
    await fireEvent.changeText(u.getByLabelText('Message text'), 'on my way');
    toEnd.mockClear();
    await fireEvent.press(u.getByLabelText('Send message'));
    await u.findByLabelText(/Message: on my way/);
    await waitFor(() => expect(toEnd).toHaveBeenCalledWith({ animated: !reduced }));
    expect(await longer(1460)).toBe(1);
  });

  it('a message that could not be sent is the reader\'s own too: its row at the end comes into view', async () => {
    const { u, toEnd, at, longer } = await chat();
    await at(840);
    await at(300);
    postMock.mockRejectedValue(axiosErr({}));
    await fireEvent.changeText(u.getByLabelText('Message text'), 'on my way');
    toEnd.mockClear();
    await fireEvent.press(u.getByLabelText('Send message'));
    await u.findByLabelText(/Message: on my way/);
    await waitFor(() => expect(toEnd).toHaveBeenCalled());
    expect(await longer(1460)).toBe(1);
  });
});
