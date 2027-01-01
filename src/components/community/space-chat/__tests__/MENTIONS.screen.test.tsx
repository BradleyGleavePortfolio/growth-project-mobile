/**
 * COMMUNITY-MENTIONS-M, FIX-1076-1 (OPERATOR RULING OR-1210-10): NM7, the space chat screen hands the composer the
 * space's visibility from its cohort row (GET /community/cohorts sends it for every role, as it sends posting_policy),
 * so a coach's tag in a 'clients' space keeps the full name and in any other space reads the first name. Without it a
 * build that leaves the screen alone passes NM1 to NM6 and puts first names in every 'clients' tag, which the server
 * drops. The switch and the cohort row are stood in as CommunitySpaceChatScreen.test.tsx stands them in; the composer,
 * the @ list and the rule are the real ones.
 */
import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockFlags = { communitySpaceChat: true, communityVoiceNotes: false, communitySpaceMentions: true };
jest.mock('../../../../config/featureFlags', () => ({ featureFlags: mockFlags }));
jest.mock('@react-navigation/native', () => ({
  StackActions: jest.requireActual('@react-navigation/native').StackActions,
  useRoute: () => ({ params: { cohortId: 'space-a' } }),
  useNavigation: () => ({ navigate: jest.fn(), dispatch: jest.fn(), goBack: jest.fn(), getState: () => ({ routeNames: ['CommunityTab', 'CommunitySpaceChat'] }) }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, right: 0, left: 0 }),
}));
jest.mock('../../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'viewer', name: 'Dana Cole' }) }));
jest.mock('../../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true }),
  isEffectivelyOnline: () => true,
}));
// The coach's cohort row; `visibility` is what GET /community/cohorts sends (absent: an older server).
const mockSpace: { visibility?: string } = {};
jest.mock('../../../../hooks/useCommunity', () => ({
  useCommunityMe: () => ({}),
  useCommunityCohorts: () => ({
    data: { cohorts: [{ id: 'space-a', workspace_id: 'ws', name: 'Morning crew', member_count: 3, my_role: 'coach', kind: 'chat', ...mockSpace }] },
    isLoading: false, isError: false,
  }),
}));
const mockGet = jest.fn();
jest.mock('../../../../services/api', () => ({
  __esModule: true,
  default: { get: (...a: unknown[]) => mockGet(...a), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() },
}));
const mockStore = new Map<string, string>();
jest.mock('../../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: (k: string) => mockStore.get(k),
    getStringAsync: async (k: string) => mockStore.get(k),
    getAllKeys: async () => [...mockStore.keys()],
    set: (k: string, v: string) => { mockStore.set(k, v); },
    delete: (k: string) => { mockStore.delete(k); },
  },
}));
const mockChat = {
  messages: [], list: { isSuccess: true, isLoading: false, isError: false, hasNextPage: false, data: { pages: [{}] } },
  pending: [], noAccess: false, readSettled: true, readCursor: null,
  reply: null, held: null, setReply: jest.fn(), setHeld: jest.fn(), readable: jest.fn(), markRead: jest.fn(), send: jest.fn(),
};
jest.mock('../useSpaceChat', () => ({ useSpaceChat: () => mockChat }));
jest.mock('../spaceChatOutbox', () => ({
  REJECTED_WORDS: { title: 'Not sent', message: 'Change it and send again.' },
  spaceOutbox: { discard: jest.fn(), refusalShown: () => false, onSent: () => () => undefined },
  useSpaceOutbox: () => [],
}));
jest.mock('../useSpaceVoiceOutbox', () => ({ useSpaceVoiceOutbox: () => ({ rows: [], send: jest.fn() }) }));
jest.mock('../../SpaceDrawer', () => ({ SpaceListButton: () => null }));
jest.mock('../SpaceChatMic', () => () => null);
jest.mock('../SpaceInfoSheet', () => () => null);
jest.mock('../SpaceMessageSheet', () => () => null);
jest.mock('../../../messaging/ReplyComposer', () => ({ ReplyComposer: () => null }));
jest.mock('../../../messaging/ConversationClosed', () => ({
  useServerAnswered: () => true, ConversationClosedLine: () => null, CLOSED_LINE: 'This conversation is closed',
}));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

const Screen = require('../../../../screens/community/CommunitySpaceChatScreen').default;

const settle = async () => {
  for (let i = 0; i < 10; i += 1) await act(async () => { await new Promise((resolve) => setTimeout(resolve, 0)); });
};
type Node = { props: Record<string, unknown>; children: (Node | string)[] };
const textOf = (n: Node | string): string => (typeof n === 'string' ? n : n.children.map(textOf).join(''));

let client: QueryClient;
beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  mockGet.mockReset().mockImplementation(async (url: string) => (url.endsWith('/members')
    ? { data: { members: [{ user_id: 'viewer', display_name: 'Dana Cole', role: 'coach' }, { user_id: 'u-jordan', display_name: 'Jordan Lee', role: 'student' }], next_cursor: null } }
    : { data: {} }));
  delete mockSpace.visibility;
});
afterEach(() => {
  client.clear();
  mockStore.clear();
});

/** The coach opens the space, types "@", picks "Jordan Lee" from the list: what the box holds. */
const pickedIn = async (visibility: string): Promise<string> => {
  mockSpace.visibility = visibility;
  const r = await render(<QueryClientProvider client={client}><Screen /></QueryClientProvider>);
  await settle();
  await act(async () => { fireEvent.changeText(r.getByTestId('space-chat-composer-field'), 'hi @'); });
  await settle();
  await waitFor(() => expect(r.getByTestId('space-mention-row-u-jordan')).toBeTruthy());
  expect(r.getByLabelText('Mention Jordan Lee')).toBeTruthy();
  await act(async () => { fireEvent.press(r.getByTestId('space-mention-row-u-jordan')); });
  await settle();
  const f = r.getByTestId('space-chat-composer-field') as unknown as Node;
  const words = typeof f.props.value === 'string' ? f.props.value : textOf(f);
  await r.unmount();
  return words;
};

describe('FIX-1076-1 NM7: the screen hands the composer its space\'s visibility', () => {
  it('NM7: a coach\'s tag in a \'clients\' space keeps the full name: "@Jordan Lee"', async () => {
    expect(await pickedIn('clients')).toBe('hi @Jordan Lee ');
  });

  it('NM7: a coach\'s tag in a \'package\' space reads the first name: "@Jordan"', async () => {
    expect(await pickedIn('package')).toBe('hi @Jordan ');
  });
});
