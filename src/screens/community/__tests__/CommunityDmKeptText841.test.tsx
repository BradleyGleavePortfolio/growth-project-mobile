/**
 * CHAT-DISCARD (owner 10-21, op 1) on the community DM, at screen level (Opus C3, m#841): the real
 * CommunityDmThreadScreen and ComposerInput keep half-typed text with that DM on the device. It is back after leaving
 * and opening the DM again and after the app closed (device copy, memory empty); another DM stays empty; a failed send
 * puts the text back; a sent message and a sign-out leave the box empty.
 * DM-PARITY-DM-M: the box is the shared 1:1 body's (the same kept draft, dm:<workspace>:<person>); a text sent goes to
 * the space chat outbox, so a failed one stays in the thread as Not sent (kept on the device) instead of going back into
 * the box, and Try again sends it.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockDisk = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined, // the AsyncStorage fallback in release builds: no synchronous read
    getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); },
    delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
}));
jest.mock('../../../components/community/SafetyMenu', () => () => null);
jest.mock('../../../theme/useTheme', () => {
  const { lightTokens } = jest.requireActual('../../../theme/tokens');
  return { useTheme: () => ({ colorScheme: 'light', semanticColors: lightTokens }) };
});
const mockParams: { current: Record<string, unknown> } = { current: {} };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn() }),
  useRoute: () => ({ params: mockParams.current }),
  useFocusEffect: () => undefined, // the DM's status band (FR-880R4)
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me-1', firstName: 'Dana' }) }));
const mockSend = jest.fn();
// DM-PARITY-DM-M: the thread's texts go through the space chat outbox (the dm: transport) to dmChatApi.send's POST, as
// the account that queued them; mockSend stands in for that POST (its words and key), the read stays useDmMessages.
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: {
    get: jest.fn(async () => ({ data: {} })),
    post: async (_url: string, body: { body: string }, cfg: { headers: Record<string, string> }) => {
      await mockSend({ body: body.body, idempotencyKey: cfg.headers['Idempotency-Key'] });
      return { data: { message: { id: '00000001-0000-4000-8000-000000000000', thread_id: 't-1', sender_user_id: '00000002-0000-4000-8000-000000000000',
        recipient_user_id: '00000003-0000-4000-8000-000000000000', body: body.body, created_at: '2026-11-03T18:00:00.000Z', deleted: false } }, headers: {} };
    },
  },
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
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true, isInternetReachable: true }),
  isEffectivelyOnline: jest.requireActual('../../../hooks/useNetworkStatus').isEffectivelyOnline,
}));
let mockWorkspace: string | null = 'ws-1';
jest.mock('../../../hooks/useCommunity', () => ({
  // No workspace yet = /community/me still loading (FX-872: the DM read waits for it, so nothing is answered yet).
  useCommunityMe: () => (mockWorkspace
    ? { data: { workspace_id: mockWorkspace }, isLoading: false, isError: false, isSuccess: true }
    : { data: undefined, isLoading: true, isError: false, isSuccess: false }),
  communityKeys: jest.requireActual('../../../hooks/useCommunity').communityKeys, // DM-PARITY-DM-M: the thread's re-read
  useDmMessages: (ws: string) => (ws
    ? { data: [], isLoading: false, isError: false, isSuccess: true, isFetchedAfterMount: true, isStale: false }
    : { data: undefined, isLoading: true, isError: false, isSuccess: false, isFetchedAfterMount: false, isStale: true }),
  usePosts: () => ({ data: [], isLoading: false, isError: false, isSuccess: true, isFetchedAfterMount: true, isStale: false }),
  useSendDm: () => ({ mutateAsync: mockSend, isPending: false }),
  // COACH-DM-CLIENT-M: the thread reads my coach's name (no name known here).
  useMyCoachName: () => ({ name: null, settled: true }),
}));

const CommunityDmThreadScreen = require('../CommunityDmThreadScreen').default;
const { authEvents } = require('../../../utils/authEvents');
const { CHAT_DRAFT_KEY_PREFIX } = require('../../../lib/chatDrafts');

const FIELD = 'space-chat-composer-field';
let qc = new QueryClient();
const thread = () => <QueryClientProvider client={qc}><CommunityDmThreadScreen /></QueryClientProvider>;
const open = async (recipientId: string) => {
  mockParams.current = { recipientId, participantLabel: 'Jordan Lee' };
  return render(thread());
};
const boxOf = (r: Awaited<ReturnType<typeof render>>): string => r.getByTestId(FIELD).props.value;

beforeEach(async () => {
  qc = new QueryClient();
  mockWorkspace = 'ws-1';
  mockSend.mockReset().mockResolvedValue({ id: 'dm-1' });
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  authEvents.emit('logout');
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
});
afterEach(() => jest.restoreAllMocks());

it('keeps half-typed text with that DM: back after leaving, never in another DM', async () => {
  const a = await open('coach-1');
  await fireEvent.changeText(a.getByTestId(FIELD), 'Hey, loved th');
  await a.unmount();
  const other = await open('member-2');
  expect(boxOf(other)).toBe('');
  await other.unmount();
  const back = await open('coach-1');
  expect(boxOf(back)).toBe('Hey, loved th');
  await waitFor(() => expect(mockDisk.get(`${CHAT_DRAFT_KEY_PREFIX}me-1:dm:ws-1:coach-1`)).toContain('Hey, loved th'));
});

it('after the app closed (memory empty), the device copy fills the box', async () => {
  mockDisk.set(`${CHAT_DRAFT_KEY_PREFIX}me-1:dm:ws-1:coach-7`, JSON.stringify({ text: 'See you at the 6am cl' }));
  const r = await open('coach-7');
  await waitFor(() => expect(boxOf(r)).toBe('See you at the 6am cl'));
});

it('no box while the community workspace loads; the kept text is there once it opens (Opus C4, FX-872)', async () => {
  const a = await open('coach-1');
  await fireEvent.changeText(a.getByTestId(FIELD), 'Quick q');
  await a.unmount();
  mockWorkspace = null;
  const r = await open('coach-1');
  expect(r.queryByTestId(FIELD)).toBeNull(); // closed until the server says open
  mockWorkspace = 'ws-1';
  await r.rerender(thread());
  expect(boxOf(r)).toBe('Quick q');
  await r.unmount();
  expect(boxOf(await open('coach-1'))).toBe('Quick q');
});

it('a failed send keeps the text on the phone (Not sent, the box empty) and it is still there after leaving; Try again sends it', async () => {
  mockSend.mockRejectedValueOnce(new Error('Network Error'));
  const a = await open('coach-1');
  await fireEvent.changeText(a.getByTestId(FIELD), 'Hey, loved the new plan');
  await act(async () => { fireEvent.press(a.getByTestId('space-chat-composer-send')); });
  await waitFor(() => expect(a.getByLabelText(/^Dana, Not sent\. Hey, loved the new plan$/)).toBeTruthy());
  expect(boxOf(a)).toBe('');
  await waitFor(() => expect([...mockDisk.values()].join()).toContain('Hey, loved the new plan'));
  await a.unmount();
  const b = await open('coach-1');
  await waitFor(() => expect(b.getByLabelText(/^Dana, Not sent\. Hey, loved the new plan$/)).toBeTruthy());
  await act(async () => { fireEvent.press(b.getByLabelText('Try again')); });
  await waitFor(() => expect(mockSend).toHaveBeenLastCalledWith({ body: 'Hey, loved the new plan', idempotencyKey: expect.any(String) }));
  expect(mockSend.mock.calls[1][0]).toEqual(mockSend.mock.calls[0][0]); // the same words with the same key
  expect(boxOf(b)).toBe('');
  await b.unmount();
  expect(boxOf(await open('coach-1'))).toBe('');
});

it('a sign-out removes the kept DM text from memory and the device', async () => {
  const a = await open('coach-1');
  await fireEvent.changeText(a.getByTestId(FIELD), 'Hey, loved th');
  await a.unmount();
  await waitFor(() => expect([...mockDisk.keys()]).toHaveLength(1));
  authEvents.emit('logout');
  await waitFor(() => expect([...mockDisk.keys()]).toEqual([]));
  expect(boxOf(await open('coach-1'))).toBe('');
});
