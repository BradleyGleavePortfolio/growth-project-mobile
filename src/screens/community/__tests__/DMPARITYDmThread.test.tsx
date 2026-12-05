/**
 * DM-PARITY-DM-M (owner 203-D67, #ALM-E56; plan row DM-PARITY-DM-M (S3)): the client's one-to-one community DM thread
 * on the shared 1:1 chat body (space-chat/one-to-one/OneToOneChat.tsx, place 'dm'). Red first: the space rows with a
 * name, a tile and a time on every row and the day line; the draft kept per thread; the persisted outbox (Waiting to
 * send offline, then sent on reconnect with the row's one Idempotency-Key, the same key on Try again); words refused
 * back in the box; a block from either side closing the thread through close(err) with BLOCK-TELL's line and the row
 * kept as Not sent; Copy, Report and Block from the hold sheet (no Block on her coach); the former coach's page; the
 * thread read every 10 s while in front with realtime off.
 * The real screen, body, outbox, transport registry and react-query; only the HTTP edge (services/api), the sign-in
 * binding, the session fence, the connection, the device store, the theme, icons, realtime, navigation, the signed-in
 * person, the clipboard and SafetyMenu (its props and its two doors) are stubbed. Names and ids are fictional.
 */
import React from 'react';
import { Alert, Platform } from 'react-native';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: (...a: unknown[]) => mockGet(...a),
    post: (...a: unknown[]) => mockPost(...a),
    patch: (...a: unknown[]) => mockPost(...a),
    put: (...a: unknown[]) => mockPost(...a),
    delete: (...a: unknown[]) => mockPost(...a),
  },
  coachApi: {},
}));
jest.mock('../../../services/accountBinding', () => ({
  ...jest.requireActual('../../../services/accountBinding'),
  captureAccountBinding: jest.fn(async () => ({ subject: 'client', epoch: 1 })),
  bindingIsCurrent: jest.fn(() => true),
  isAccountChangedError: jest.fn(() => false),
  boundRequestSignal: jest.fn(() => ({ signal: undefined, done: () => undefined })),
}));
jest.mock('../../../services/sessionFence', () => ({
  ...jest.requireActual('../../../services/sessionFence'),
  sessionGeneration: () => 1,
  sessionWritesSettled: async () => undefined,
}));
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: jest.fn(() => jest.fn()), fetch: jest.fn(async () => ({ isConnected: true, isInternetReachable: true })) },
}));
const mockNet = { isOnline: true };
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: mockNet.isOnline, isInternetReachable: mockNet.isOnline ? true : false }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityDm: true } };
});
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => {
  const Icon = () => null;
  return { Ionicons: Icon, MaterialIcons: Icon, Feather: Icon };
});
const mockDisk = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: (k: string) => mockDisk.get(k),
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
  prefsStorage: { getString: () => undefined },
}));
jest.mock('../../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
const mockUser = { id: '', role: 'client', name: 'Dana Reyes', firstName: 'Dana', coach_id: '' };
jest.mock('../../../hooks/useCurrentUser', () => ({
  ...jest.requireActual('../../../hooks/useCurrentUser'),
  useCurrentUser: () => mockUser,
}));
const mockBack = jest.fn();
let mockParams: Record<string, unknown> = {};
jest.mock('@react-navigation/native', () => {
  const R = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: jest.fn(), goBack: mockBack, replace: jest.fn(), addListener: () => () => undefined, isFocused: () => true }),
    useRoute: () => ({ params: mockParams }),
    useFocusEffect: (cb: () => void | (() => void)) => R.useEffect(() => cb(), [cb]),
    useIsFocused: () => true,
  };
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => true) }));
// Every SafetyMenu drawn, with its props, and the two doors the hold sheet opens (its handle).
const mockMenus: Array<Record<string, unknown>> = [];
const mockDoors: Array<{ id: string; to: string; place: unknown }> = [];
jest.mock('../../../components/community/SafetyMenu', () => {
  const R = jest.requireActual('react');
  const { Text } = jest.requireActual('react-native');
  function MockSafetyMenu(p: Record<string, unknown> & { testID?: string; targetId: string; ref?: unknown }) {
    mockMenus.push(p);
    R.useImperativeHandle(p.ref, () => ({
      open: (to: string) => { mockDoors.push({ id: p.targetId, to, place: p.place }); return true; },
      block: () => { mockDoors.push({ id: p.targetId, to: 'block', place: p.place }); return true; },
    }));
    return p.trigger === false ? null : <Text testID={p.testID}>menu</Text>;
  }
  return { __esModule: true, default: MockSafetyMenu };
});

/* eslint-disable @typescript-eslint/no-var-requires */
const CommunityDmThreadScreen = require('../CommunityDmThreadScreen').default;
const { authEvents } = require('../../../utils/authEvents');
const Clipboard = require('expo-clipboard');
/* eslint-enable @typescript-eslint/no-var-requires */

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1);
const CLIENT = uuid(10);
const COACH = uuid(20);
const FORMER = uuid(21);
const FORMER_WS = uuid(2);
const PEER = uuid(30);
const ME_URL = '/community/me';
const COACH_URL = '/v1/clients/me/coach';
const urlOf = (ws: string, other: string) => `/community/workspaces/${ws}/dms/${other}/messages`;
const ME = {
  feature_flag_state: 'enabled', workspace_id: WS,
  membership: { id: uuid(40), role: 'client', notify_level: 'live', dm_enabled_effective: true, last_read_message_at: null, joined_at: '2026-10-01T09:00:00.000Z' },
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false },
};
const msg = (n: number, from: string, to: string, body: string, at: string, ws = WS) => ({
  id: uuid(n), thread_id: `${ws}:${[from, to].sort().join(':')}`, sender_user_id: from, recipient_user_id: to, body, created_at: at, deleted: false,
});
const axiosErr = (status: number, data: Record<string, unknown>) => Object.assign(new Error(`HTTP ${status}`), { isAxiosError: true, response: { status, data } });

let http: Record<string, unknown> = {};
function serve(answers: Record<string, unknown>) {
  http = answers;
  mockGet.mockImplementation(async (url: string) => {
    const key = url.split('?')[0];
    if (!(key in http)) throw axiosErr(404, { error: 'not_found' });
    if (http[key] instanceof Error) throw http[key];
    return { data: http[key], headers: {} };
  });
}
const sends = () => mockPost.mock.calls.filter((c) => String(c[0]).includes('/dms/'));

let qc: QueryClient;
const mount = async () => {
  const view = await render(<QueryClientProvider client={qc}><CommunityDmThreadScreen /></QueryClientProvider>);
  return view;
};
type View = Awaited<ReturnType<typeof mount>>;
const type = async (v: View, words: string) => { await fireEvent.changeText(v.getByTestId('space-chat-composer-field'), words); };
const send = async (v: View) => { await fireEvent.press(v.getByTestId('space-chat-composer-send')); };
/** What the list is handed (the test renderer never measures it, so a row added after it first drew is not drawn). */
const items = (v: View) => v.getByTestId('space-chat-list').props.data as Array<{ type: string; key: string; r?: { body: string; state: string }; m?: { body: string } }>;
/** Leave the thread and come back (a fresh list draws every row it holds). */
const again = async (v: View) => { await v.unmount(); return mount(); };

let alert: jest.SpyInstance;
const realOS = Platform.OS;
beforeEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'android' }); // the sheet runs its row at once
  authEvents.emit('logout'); // a fresh outbox per case
  mockDisk.clear();
  mockGet.mockReset();
  mockPost.mockReset();
  mockMenus.length = 0;
  mockDoors.length = 0;
  mockBack.mockReset();
  mockNet.isOnline = true;
  mockUser.id = CLIENT;
  mockUser.coach_id = COACH;
  mockParams = {};
  qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
});
afterEach(() => {
  Object.defineProperty(Platform, 'OS', { configurable: true, get: () => realOS });
  alert.mockRestore();
  qc.clear();
});

const COACH_THREAD = [
  msg(103, COACH, CLIENT, 'Keep Friday easy.', '2026-11-03T18:05:00.000Z'),
  msg(102, CLIENT, COACH, 'Leg day done', '2026-11-03T17:40:00.000Z'),
  msg(101, COACH, CLIENT, 'How did it go?', '2026-11-02T09:15:00.000Z'),
];
const PEER_THREAD = [
  msg(202, PEER, CLIENT, 'See you at the track', '2026-11-03T18:05:00.000Z'),
  msg(201, CLIENT, PEER, 'On my way', '2026-11-03T17:59:00.000Z'),
];

describe('DM-PARITY-DM-M: the client\'s DM thread on the shared 1:1 body', () => {
  it('ROWS: her coach\'s thread draws space rows: a name, a tile and a time on every row, the Coach mark only on her coach, a day line between days; no bubbles', async () => {
    serve({ [ME_URL]: ME, [COACH_URL]: { id: COACH, name: 'Sam Okafor' }, [urlOf(WS, COACH)]: { messages: COACH_THREAD } });
    mockParams = { recipientId: COACH };
    const v = await mount();
    await v.findByTestId(`space-chat-row-${uuid(103)}`);
    expect(v.getByTestId('one-to-one-chat')).toBeTruthy();
    expect(v.queryByTestId(`dm-message-${uuid(103)}`)).toBeNull();
    for (const [n, name, coach] of [[103, 'Sam Okafor', true], [102, 'Dana Reyes', false], [101, 'Sam Okafor', true]] as const) {
      const row = within(v.getByTestId(`space-chat-row-${uuid(n)}`));
      expect(row.getByText(name)).toBeTruthy();
      expect(row.queryAllByText('Coach')).toHaveLength(coach ? 1 : 0);
      expect(row.getByText(/^\d{1,2}:\d{2} (am|pm)$/)).toBeTruthy();
    }
    const keys = (v.getByTestId('space-chat-list').props.data as Array<{ type: string }>).map((i) => i.type);
    expect(keys.filter((t) => t === 'day')).toHaveLength(2);
    expect(v.getByTestId('space-chat-composer-field').props.maxLength).toBe(4000);
  });

  it('PEER: a peer\'s thread names the peer on her rows, with no Coach mark; her coach\'s Block rule does not apply to the peer', async () => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const v = await mount();
    const row = within(await v.findByTestId(`space-chat-row-${uuid(202)}`));
    expect(row.getByText('Jo Park')).toBeTruthy();
    expect(row.queryByText('Coach')).toBeNull();
    await fireEvent(v.getByTestId(`space-chat-row-${uuid(202)}`), 'longPress');
    expect(v.getByLabelText('Block Jo Park')).toBeTruthy();
  });

  it('DRAFT: the box keeps its words per thread (dm:<workspace>:<person>)', async () => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD }, [urlOf(WS, COACH)]: { messages: COACH_THREAD }, [COACH_URL]: { id: COACH, name: 'Sam Okafor' } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const a = await mount();
    await a.findByTestId(`space-chat-row-${uuid(202)}`);
    await type(a, 'half written');
    await a.unmount();
    mockParams = { recipientId: COACH };
    const b = await mount();
    await b.findByTestId(`space-chat-row-${uuid(103)}`);
    expect(b.getByTestId('space-chat-composer-field').props.value).toBe('');
    await b.unmount();
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const c = await mount();
    await c.findByTestId(`space-chat-row-${uuid(202)}`);
    await waitFor(() => expect(c.getByTestId('space-chat-composer-field').props.value).toBe('half written'));
  });

  it('OUTBOX: offline, a text waits on the phone (Waiting to send, no request); back online it goes once with its Idempotency-Key, and Try again after a failure reuses that key', async () => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const v = await mount();
    await v.findByTestId(`space-chat-row-${uuid(202)}`);
    mockNet.isOnline = false;
    await v.rerender(<QueryClientProvider client={qc}><CommunityDmThreadScreen /></QueryClientProvider>);
    await type(v, 'Running late');
    await send(v);
    await waitFor(() => expect(items(v).find((i) => i.type === 'local')?.r).toMatchObject({ body: 'Running late', state: 'waiting' }));
    const w = await again(v);
    expect(within(await w.findByTestId(`space-chat-row-${items(w).find((i) => i.type === 'local')?.key}`)).getByLabelText(/^Dana Reyes, Waiting to send\. Running late$/)).toBeTruthy();
    expect(sends()).toHaveLength(0);
    mockPost.mockRejectedValueOnce(axiosErr(500, { error: 'server' }));
    mockNet.isOnline = true;
    await w.rerender(<QueryClientProvider client={qc}><CommunityDmThreadScreen /></QueryClientProvider>);
    await waitFor(() => expect(sends()).toHaveLength(1));
    const [url, body, config] = sends()[0] as [string, unknown, { headers: Record<string, string> }];
    expect(url).toBe(urlOf(WS, PEER));
    expect(body).toEqual({ body: 'Running late' });
    const key = config.headers['Idempotency-Key'];
    expect(key).toEqual(expect.any(String));
    await waitFor(() => expect(items(w).find((i) => i.type === 'local')?.r?.state).toBe('failed'));
    const x = await again(w);
    const retry = await x.findByLabelText('Try again');
    mockPost.mockResolvedValueOnce({ data: { message: msg(203, CLIENT, PEER, 'Running late', '2026-11-03T18:10:00.000Z') }, headers: {} });
    await fireEvent.press(retry);
    await waitFor(() => expect(sends()).toHaveLength(2));
    expect((sends()[1][2] as { headers: Record<string, string> }).headers['Idempotency-Key']).toBe(key);
  });

  it('REFUSED: words the server refuses come back into the box with the thread\'s reason', async () => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const v = await mount();
    await v.findByTestId(`space-chat-row-${uuid(202)}`);
    mockPost.mockRejectedValueOnce(axiosErr(422, { code: 'community.content.rejected', message: 'Please rephrase that message.' }));
    await type(v, 'some refused words');
    await send(v);
    await waitFor(() => expect(v.getByTestId('space-chat-composer-field').props.value).toBe('some refused words'));
    expect(alert).toHaveBeenCalledWith('Please rephrase', expect.any(String));
    expect(v.queryByTestId('community-dmthread-closed')).toBeNull();
  });

  const closesOn = async (side: string, line: string) => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const v = await mount();
    await v.findByTestId(`space-chat-row-${uuid(202)}`);
    mockPost.mockRejectedValueOnce(axiosErr(403, { error: 'forbidden', code: `community.dm.${side}` }));
    await type(v, 'Are you there');
    await send(v);
    await waitFor(() => expect(v.getByTestId('community-dmthread-closed')).toBeTruthy());
    expect(v.getByLabelText(line)).toBeTruthy();
    expect(v.queryByTestId('space-chat-composer-field')).toBeNull();
    expect(v.queryByText('See you at the track')).toBeNull();
    expect(items(v).map((i) => i.r?.body ?? i.m?.body).filter(Boolean)).toEqual(['Are you there']);
    expect(alert).not.toHaveBeenCalled();
    // Back on the thread (whose read the server now refuses the same way): still closed, her text where it was, Not sent.
    http[urlOf(WS, PEER)] = axiosErr(403, { error: 'forbidden', code: `community.dm.${side}` });
    const w = await again(v);
    expect(await w.findByLabelText('Dana Reyes, Not sent. Are you there')).toBeTruthy();
    expect(w.getByLabelText('Try again')).toBeTruthy();
    expect(await w.findByLabelText(line)).toBeTruthy();
    expect(w.queryByTestId('space-chat-composer-field')).toBeNull();
  };
  it('CLOSE: a send refused as blocked by them closes the thread through close(err): no box, the BLOCK-TELL line, her text kept as Not sent', async () => {
    await closesOn('blocked_by_them', 'Jo Park has blocked you');
  });
  it('CLOSE: a send refused as blocked by me closes the thread through close(err): no box, the BLOCK-TELL line, her text kept as Not sent', async () => {
    await closesOn('blocked_by_you', 'You blocked them. Unblock in Settings');
  });

  it('CLOSE: a 403 that is not a closed thread (DMs turned off) keeps it open and says why (describeCommunityFailure)', async () => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const v = await mount();
    await v.findByTestId(`space-chat-row-${uuid(202)}`);
    mockPost.mockRejectedValueOnce(axiosErr(403, { error: 'forbidden', code: 'community.dm.disabled' }));
    await type(v, 'Hello');
    await send(v);
    await waitFor(() => expect(alert).toHaveBeenCalledTimes(1));
    expect(v.queryByTestId('community-dmthread-closed')).toBeNull();
    expect(v.getByTestId('space-chat-composer-field')).toBeTruthy();
  });

  it('COPY, REPORT, BLOCK: the hold sheet copies the words, and runs Report and Block through the row\'s SafetyMenu (place dm)', async () => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const v = await mount();
    const id = uuid(202);
    await fireEvent(await v.findByTestId(`space-chat-row-${id}`), 'longPress');
    await fireEvent.press(v.getByLabelText('Copy'));
    await waitFor(() => expect(Clipboard.setStringAsync).toHaveBeenCalledWith('See you at the track'));
    await fireEvent(v.getByTestId(`space-chat-row-${id}`), 'longPress');
    await fireEvent.press(v.getByLabelText('Report this content'));
    await fireEvent(v.getByTestId(`space-chat-row-${id}`), 'longPress');
    await fireEvent.press(v.getByLabelText('Block Jo Park'));
    await waitFor(() => expect(mockDoors).toEqual([{ id, to: 'reasons', place: 'dm' }, { id, to: 'block', place: 'dm' }]));
    // The row's own ••• is the same menu, in the dm place.
    expect(mockMenus.some((m) => m.testID === `space-chat-menu-${id}` && m.place === 'dm' && m.authorName === 'Jo Park')).toBe(true);
  });

  it('COACH: no Block on her own coach, from the sheet or the row\'s menu', async () => {
    serve({ [ME_URL]: ME, [COACH_URL]: { id: COACH, name: 'Sam Okafor' }, [urlOf(WS, COACH)]: { messages: COACH_THREAD } });
    mockParams = { recipientId: COACH };
    const v = await mount();
    const id = uuid(103);
    await fireEvent(await v.findByTestId(`space-chat-row-${id}`), 'longPress');
    expect(v.getByLabelText('Report this content')).toBeTruthy();
    expect(v.queryByLabelText(/^Block/)).toBeNull();
    const menu = mockMenus.filter((m) => m.testID === `space-chat-menu-${id}`).pop();
    expect(menu?.viewerCoachId).toBe(COACH);
  });

  it('FORMER: her former coach\'s thread is his community\'s page (the masthead, his name on his rows, no Coach mark, Block kept)', async () => {
    const me = { ...ME, former_coach_dms: [{ workspace_id: FORMER_WS, coach_user_id: FORMER, coach_display_name: 'Ray Lind' }] };
    const thread = [msg(301, FORMER, CLIENT, 'Good luck out there', '2026-11-03T18:05:00.000Z', FORMER_WS)];
    serve({ [ME_URL]: me, [COACH_URL]: { id: COACH, name: 'Sam Okafor' }, [urlOf(FORMER_WS, FORMER)]: { messages: thread } });
    mockParams = { recipientId: FORMER };
    const v = await mount();
    const row = within(await v.findByTestId(`space-chat-row-${uuid(301)}`));
    expect(v.queryByTestId('community-dmthread-header')).toBeNull();
    expect(row.getByText('Ray Lind')).toBeTruthy();
    expect(row.queryByText('Coach')).toBeNull();
    await fireEvent(v.getByTestId(`space-chat-row-${uuid(301)}`), 'longPress');
    expect(v.getByLabelText('Block Ray Lind')).toBeTruthy();
    expect(mockGet.mock.calls.some((c) => String(c[0]) === urlOf(FORMER_WS, FORMER))).toBe(true);
  });

  it('POLL: realtime off, the open thread is read every 10 s while in front', async () => {
    serve({ [ME_URL]: ME, [urlOf(WS, PEER)]: { messages: PEER_THREAD } });
    mockParams = { recipientId: PEER, participantLabel: 'Jo Park' };
    const timers = jest.spyOn(global, 'setInterval');
    const v = await mount();
    await v.findByTestId(`space-chat-row-${uuid(202)}`);
    const every = timers.mock.calls.filter(([, ms]) => ms === 10_000);
    expect(every).toHaveLength(1);
    // A new message on the next tick's read is drawn with no push and no ping.
    http[urlOf(WS, PEER)] = { messages: [msg(204, PEER, CLIENT, 'Lap two now', '2026-11-03T18:20:00.000Z'), ...PEER_THREAD] };
    const reads = mockGet.mock.calls.filter(([u]) => u === urlOf(WS, PEER)).length;
    await act(async () => { (every[0][0] as () => void)(); });
    await waitFor(() => expect(items(v)[0].m?.body).toBe('Lap two now'));
    expect(mockGet.mock.calls.filter(([u]) => u === urlOf(WS, PEER)).length).toBe(reads + 1);
    timers.mockRestore();
  });
});
