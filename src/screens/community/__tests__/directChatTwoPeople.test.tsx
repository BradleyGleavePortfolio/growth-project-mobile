/**
 * LATE-ANSWERS-M, point a, on a page that awaits mutateAsync() itself: the real direct chat, its composer and hooks, on the
 * app's own queryClient. Two clients of one coach use one phone, so the message list of the chat has the same key for both.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a), patch: jest.fn(), put: jest.fn(), delete: jest.fn() },
  coachApi: {},
}));
const mockTheme = () => {
  const tokens = jest.requireActual('../../../theme/tokens');
  return { colors: jest.requireActual('../../../constants/colors').default, tokens: tokens.default, semanticColors: tokens.lightTokens, colorScheme: 'light', isDark: false };
};
jest.mock('../../../theme/useTheme', () => ({ useTheme: () => mockTheme() }));
jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => mockTheme() }));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
const mockDisk = new Map<string, string>();
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: (k: string) => mockDisk.get(k), getStringAsync: async (k: string) => mockDisk.get(k),
    set: async (k: string, v: string) => { mockDisk.set(k, v); }, delete: async (k: string) => { mockDisk.delete(k); },
    getAllKeys: async () => [...mockDisk.keys()],
  },
  prefsStorage: { getString: () => undefined },
}));
jest.mock('../../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
jest.mock('../../../components/community/SafetyMenu', () => () => null);
let mockUser: { id: string; role: string; coach_id: string };
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => mockUser }));
jest.mock('@react-navigation/native', () => {
  const R = require('react');
  return {
    useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => undefined, setOptions: () => undefined }),
    useRoute: () => ({ params: { recipientId: '00000020-0000-4000-8000-000000000000' } }),
    useFocusEffect: (cb: () => void | (() => void)) => R.useEffect(() => cb(), [cb]),
    useIsFocused: () => true,
  };
});

const { queryClient, settleAndClearQueryCache } = require('../../../services/queryClient') as typeof import('../../../services/queryClient');
const { authEvents } = require('../../../utils/authEvents') as typeof import('../../../utils/authEvents');
const CommunityDmThreadScreen = require('../CommunityDmThreadScreen').default;

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const WS = uuid(1), COACH = uuid(20), FIRST = uuid(10), NEXT = uuid(11);
const FIELD = 'community-dmthread-composer-field';
const person = (id: string) => ({ id, role: 'student', coach_id: COACH });
const message = (n: number, to: string, body: string) => ({
  id: uuid(n), thread_id: `${WS}:t`, sender_user_id: COACH, recipient_user_id: to, body, created_at: '2026-12-24T10:00:00Z', deleted: false,
});
const ME = {
  feature_flag_state: 'enabled', workspace_id: WS,
  membership: { id: uuid(40), role: 'client', notify_level: 'live', dm_enabled_effective: true, last_read_message_at: null, joined_at: '2026-12-01T10:00:00Z' },
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false },
};
const serves = (messages: object[]) => mockGet.mockImplementation(async (url: string) => ({
  data: { '/community/me': ME, '/v1/clients/me/coach': { id: COACH, name: 'Alex Morgan' } }[url.split('?')[0]] ?? { messages }, headers: {},
}));
const open = () => render(<QueryClientProvider client={queryClient}><CommunityDmThreadScreen /></QueryClientProvider>);
const turns = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });

let box: jest.SpyInstance;
beforeEach(() => { mockUser = person(FIRST); box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { queryClient.clear(); box.mockRestore(); });

/** The first person sends "Running late" to the coach on a slow line. */
async function sendsOnASlowLine() {
  let end: (good: boolean) => void = () => undefined;
  mockPost.mockImplementation(() => new Promise((ok, no) => {
    end = (good) => (good ? ok({ data: { ...message(950, COACH, 'Running late'), sender_user_id: FIRST }, headers: {} }) : no(new Error('Network Error')));
  }));
  serves([message(901, FIRST, 'For the first person')]);
  const view = await open();
  await waitFor(() => expect(view.getByText('For the first person')).toBeTruthy());
  await fireEvent.changeText(view.getByTestId(FIELD), 'Running late');
  await fireEvent.press(view.getByLabelText('Send'));
  await turns();
  expect(mockPost).toHaveBeenCalledTimes(1);
  return { view, end: async (good: boolean) => { await act(async () => end(good)); await turns(); } };
}

it.each([['good', true], ['bad', false]] as const)('a message of the first person, a %s answer after the sign-out: the next one sees only their own chat, no box, no words', async (_what, good) => {
  const { view, end } = await sendsOnASlowLine();
  await view.unmount();
  await settleAndClearQueryCache(); // what sign-out does with the lists in memory
  authEvents.emit('logout');
  mockUser = person(NEXT);
  serves([message(902, NEXT, 'For the next person')]);
  const next = await open();
  await waitFor(() => expect(next.getByText('For the next person')).toBeTruthy());
  mockGet.mockImplementation(() => new Promise(() => undefined)); // a re-read is still on its way
  await end(good);
  expect(next.queryByText('For the first person')).toBeNull();
  expect(next.queryByText('Running late')).toBeNull();
  expect(next.queryByText('For the next person')).not.toBeNull();
  expect(next.getByTestId(FIELD).props.value).toBe('');
  expect(box).not.toHaveBeenCalled();
});

it('one person: a message that fails says so once and the words are back in the box', async () => {
  const { view, end } = await sendsOnASlowLine();
  await end(false);
  expect(box).toHaveBeenCalledTimes(1);
  expect(view.getByTestId(FIELD).props.value).toBe('Running late');
});
