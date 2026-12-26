import React from 'react';
import { render } from '@testing-library/react-native';

const mockFlags = { communitySpaceChat: true, communityVoiceNotes: true, communityTab: true, coachCommunity: true };
jest.mock('../../../config/featureFlags', () => ({ featureFlags: mockFlags }));
const mockParams = { current: { cohortId: 'space-a' } as { cohortId: string; messageId?: string } };
jest.mock('@react-navigation/native', () => ({
  StackActions: { popTo: () => ({}) },
  useRoute: () => ({ params: mockParams.current }),
  useNavigation: () => ({ navigate: jest.fn(), getState: () => ({ routeNames: ['CoachCommunityHome', 'CoachCommunityCohortDetail', 'CommunitySpaceChat'] }) }),
  useIsFocused: () => true,
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: require('react-native').View,
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, right: 0, left: 0 }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'viewer', name: 'Viewer' }) }));
jest.mock('../../../hooks/useNetworkStatus', () => ({
  useNetworkStatus: () => ({ isOnline: true }),
  isEffectivelyOnline: () => true,
}));
const mockListed = { current: true };
const mockPurpose = { current: undefined as string | undefined, role: 'coach', kind: 'chat' };
jest.mock('../../../hooks/useCommunity', () => ({
  useCommunityCohorts: () => ({
    data: { cohorts: (mockListed.current ? ['space-a', 'space-b'] : []).map((id) => ({
      id, name: id, member_count: 4, my_role: mockPurpose.role, kind: mockPurpose.kind,
      description: mockPurpose.current,
    })) },
    isLoading: false, isError: false,
  }),
}));
jest.mock('../../../components/community/space-chat/SpaceBellMenu', () => ({ SpaceBell: () => null }));
jest.mock('../../../components/community/space-chat/useSpaceLeaveMute', () => ({ useSpaceLeaveMute: () => ({ lefts: [], threads: [], stateOf: () => null }) }));
const mockMarkRead = jest.fn(async (_cohortId: string, _messageId: string) => true);
const mockChats = Object.fromEntries(['space-a', 'space-b'].map((id, n) => [id, {
  messages: [3, 2, 1].map((k) => ({
    id: `${id}-${k}`, cohort_id: id, kind: 'text', body: `Row ${k}`, sender_user_id: 'author',
    created_at: `2026-11-${n ? '01' : '10'}T10:0${k}:00.000Z`, sender: { name: 'Author' },
  })),
  list: { isSuccess: true, isLoading: false, isError: false, hasNextPage: false, data: { pages: [{}] } },
  pending: [], noAccess: false, readSettled: true,
  readCursor: null as null | { last_read_at: string | null; last_read_message_id: string | null },
  reply: null, held: null, setReply: jest.fn(), setHeld: jest.fn(), readable: jest.fn(),
  markRead: (messageId: string) => mockMarkRead(id, messageId),
}]));
jest.mock('../../../components/community/space-chat/useSpaceChat', () => ({
  useSpaceChat: (id: string) => mockChats[id],
}));
jest.mock('../../../components/community/space-chat/useSpaceVoiceOutbox', () => ({
  useSpaceVoiceOutbox: () => ({ rows: [] }),
}));
jest.mock('../../../components/community/SpaceDrawer', () => ({ SpaceListButton: () => null }));
jest.mock('../../../components/community/space-chat/SpaceChatComposer', () => () => require('react').createElement(require('react-native').Text, null, 'the box'));
jest.mock('../../../components/community/space-chat/SpaceChatMic', () => () => null);
jest.mock('../../../components/community/space-chat/SpaceInfoSheet', () => () => null);
jest.mock('../../../components/community/space-chat/SpaceMessageSheet', () => () => null);
jest.mock('../../../components/messaging/ConversationClosed', () => ({
  useServerAnswered: () => true, ConversationClosedLine: () => null, CLOSED_LINE: 'This conversation is closed',
}));
jest.mock('../../../components/community/space-chat/SpaceChatRow', () => {
  const React = require('react');
  const { Text } = require('react-native');
  return {
    __esModule: true,
    default: ({ id }: { id: string }) => React.createElement(Text, { testID: `row-${id}` }, id),
    DayLine: () => null, HashGlyph: () => null, MenuGlyph: () => null, NewMessagesLine: () => null,
    spaceDay: () => 'Today', SMALL_GREY: '#2C2C2C', PHOTO_WORD: 'Photo',
  };
});
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn() }));

const Screen = require('../CommunitySpaceChatScreen').default;

// GET /community/cohorts answers a coach with the spaces of the communities that coach owns (server, findCohortsForUser).
it.each([[true, 1], [false, 0]])('OBSERVED: the space in the coach list %s: rows draw, name and box %i', async (listed, n) => {
  mockListed.current = listed;
  const r = await render(<Screen />);
  expect(r.getByTestId('row-space-a-3')).toBeTruthy();
  expect(r.queryAllByText('space-a')).toHaveLength(n);
  expect(r.queryAllByText('the box')).toHaveLength(n);
  expect(r.queryAllByTestId('space-chat-info')).toHaveLength(n);
  expect(r.getByTestId('space-chat-spaces')).toBeTruthy();
});
