/**
 * LATE-ANSWERS-M, point a, on a page that awaits mutateAsync() itself: the real direct chat on the app's own queryClient. Two
 * clients of one coach use one phone, so the chat's list has one key for both. One person: CommunityDmKeptText841.test.tsx.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient, settleAndClearQueryCache } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import CommunityDmThreadScreen from '../CommunityDmThreadScreen';

const mockGet = jest.fn();
const mockPost = jest.fn();
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: (...a: unknown[]) => mockGet(...a), post: (...a: unknown[]) => mockPost(...a) }, coachApi: {} }));
jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: jest.requireActual('../../../constants/colors').default, semanticColors: jest.requireActual('../../../theme/tokens').lightTokens, colorScheme: 'light', isDark: false }),
}));
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialIcons: () => null, Feather: () => null }));
jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] },
  prefsStorage: { getString: () => undefined },
}));
jest.mock('../../../api/communityRealtime', () => new Proxy({ __esModule: true }, {
  get: (target, key) => (key in target ? target[key as keyof typeof target] : () => () => undefined),
}));
jest.mock('../../../components/community/SafetyMenu', () => () => null);
const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const COACH = uuid(20), IDS: Record<string, string> = { 'the first person': uuid(10), 'the next person': uuid(11) };
let mockWho = uuid(10);
jest.mock('../../../hooks/useCurrentUser', () => ({ ...jest.requireActual('../../../hooks/useCurrentUser'), useCurrentUser: () => ({ id: mockWho, role: 'student', coach_id: '00000020-0000-4000-8000-000000000000' }) }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ navigate: jest.fn(), goBack: jest.fn(), addListener: () => () => undefined, setOptions: () => undefined }),
  useRoute: () => ({ params: { recipientId: '00000020-0000-4000-8000-000000000000' } }),
  useFocusEffect: (cb: () => void | (() => void)) => require('react').useEffect(() => cb(), [cb]),
  useIsFocused: () => true,
}));

const FIELD = 'community-dmthread-composer-field';
const message = (from: string, to: string, body: string) => ({ id: uuid(body.length), thread_id: `${uuid(1)}:t`, sender_user_id: from, recipient_user_id: to, body, created_at: '2026-12-24T10:00:00Z', deleted: false });
const ME = {
  feature_flag_state: 'enabled', workspace_id: uuid(1),
  membership: { id: uuid(40), role: 'client', notify_level: 'live', dm_enabled_effective: true, last_read_message_at: null, joined_at: '2026-12-01T10:00:00Z' },
  unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
  flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false },
};
const turns = () => act(async () => { await new Promise((r) => setTimeout(r, 40)); });
/** This person opens the chat with the coach, who wrote "For <person>". */
async function opens(who: string) {
  mockWho = IDS[who];
  const answers: Record<string, unknown> = { '/community/me': ME, '/v1/clients/me/coach': { id: COACH, name: 'Alex Morgan' } };
  mockGet.mockImplementation(async (url: string) => ({ data: answers[url.split('?')[0]] ?? { messages: [message(COACH, IDS[who], `For ${who}`)] }, headers: {} }));
  const view = await render(<QueryClientProvider client={queryClient}><CommunityDmThreadScreen /></QueryClientProvider>);
  await waitFor(() => expect(view.getByText(`For ${who}`)).toBeTruthy());
  return view;
}
/** The first person sends "Running late" to the coach on a slow line. */
async function sendsOnASlowLine() {
  let end: (good: boolean) => void = () => undefined;
  mockPost.mockReset().mockImplementation(() => new Promise((ok, no) => {
    end = (good) => (good ? ok({ data: message(uuid(10), COACH, 'Running late'), headers: {} }) : no(new Error('Network Error')));
  }));
  const view = await opens('the first person');
  await fireEvent.changeText(view.getByTestId(FIELD), 'Running late');
  await fireEvent.press(view.getByLabelText('Send'));
  await turns();
  expect(mockPost).toHaveBeenCalledTimes(1);
  return { view, end: async (good: boolean) => { await act(async () => end(good)); await turns(); } };
}

let box: jest.SpyInstance;
beforeEach(() => { box = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined); });
afterEach(() => { queryClient.clear(); box.mockRestore(); });

it.each([['good', true], ['bad', false]] as const)('a message of the first person, a %s answer after the sign-out: the next one sees only their own chat, no box and no words', async (_what, good) => {
  const { view, end } = await sendsOnASlowLine();
  await view.unmount();
  await settleAndClearQueryCache(); // what sign-out does with the lists in memory
  authEvents.emit('logout');
  const next = await opens('the next person');
  mockGet.mockImplementation(() => new Promise(() => undefined)); // a re-read is still on its way
  await end(good);
  expect(['For the first person', 'Running late'].filter((words) => next.queryByText(words))).toEqual([]);
  expect(next.queryByText('For the next person')).not.toBeNull();
  expect(next.getByTestId(FIELD).props.value).toBe('');
  expect(box).not.toHaveBeenCalled();
});
