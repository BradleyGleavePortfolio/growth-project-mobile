/**
 * EDGES-C-M: Messages without a coach is the owner's picked page (MOCK-C3 style B, B_coachless): a serif title on the
 * sand and the green coach card of the Messages list. What it says and opens is pinned by MessagesScreenNoCoach.
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';

jest.mock('../../../storage/mmkv', () => ({
  cacheStorage: {
    getString: () => undefined,
    getStringAsync: async () => undefined,
    set: async () => undefined,
    delete: async () => undefined,
  },
  prefsStorage: {
    getString: () => undefined,
    getStringAsync: async () => undefined,
    set: async () => undefined,
    delete: async () => undefined,
  },
}));
const mockList = jest.fn();
jest.mock('../../../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: [] })), post: jest.fn(), delete: jest.fn() },
  messagesApi: {
    list: (...a: unknown[]) => mockList(...a),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: jest.fn(),
    markRead: jest.fn(async () => ({ data: {} })),
  },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
let mockCoachlessEnabled = true;
jest.mock('../../../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: false, coachless_home: mockCoachlessEnabled } }),
}));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'client-1' }) }));
jest.mock('../../../hooks/useBlockedUsersHydration', () => ({
  useBlockedUsersHydration: () => ({ serverHydrationComplete: true }),
}));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
jest.mock('../../../components/coachless/CoachCodeSheet', () => () => null);

const mockParentNavigate = jest.fn();
const mockGoBack = jest.fn();
jest.mock('@react-navigation/native', () => {
  const actual = jest.requireActual('@react-navigation/native');
  return {
    ...actual,
    useRoute: () => ({ key: 'messages', name: 'Messages', params: undefined }),
    useNavigation: () => ({
      goBack: mockGoBack,
      navigate: jest.fn(),
      setParams: jest.fn(),
      getParent: () => ({ navigate: mockParentNavigate }),
    }),
    useFocusEffect: (cb: () => void | (() => void)) => {
      const React = jest.requireActual('react');
      React.useEffect(() => cb(), [cb]);
    },
  };
});

import MessagesScreen from '../MessagesScreen';
import { lightTokens, radius } from '../../../theme/tokens';

type Node = { props: Record<string, unknown>; parent: Node | null };
const css = (n: unknown) => {
  const st = (n as Node).props.style;
  return (StyleSheet.flatten((typeof st === 'function' ? st({ pressed: false }) : st) as object) ?? {}) as Record<string, unknown>;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCoachlessEnabled = true;
  mockList.mockRejectedValue({ response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } });
});

it('a serif title on the sand, then the green card: Join a coach in cream, Contact support outlined', async () => {
  const v = await render(<MessagesScreen />);
  const card = await v.findByTestId('messages-no-coach-card');
  expect(css(card)).toMatchObject({ backgroundColor: lightTokens.accent, borderRadius: radius.sheet });
  expect(v.getByText('Messages').props.accessibilityRole).toBe('header');
  expect(css(v.getByText('Messages'))).toMatchObject({ fontFamily: 'CormorantGaramond_400Regular', color: lightTokens.textPrimary });
  expect(css(v.getByText('No coach connected')).color).toBe(lightTokens.textOnAccent);
  expect(css(v.getByTestId('messages-no-coach-code'))).toMatchObject({ backgroundColor: lightTokens.textOnAccent, minHeight: 48, borderRadius: radius.button });
  expect(css(v.getByTestId('messages-no-coach-support'))).toMatchObject({ borderWidth: 1, minHeight: 48 });
  expect(css(v.getByTestId('messages-no-coach-support')).backgroundColor).toBeUndefined();
  await fireEvent.press(v.getByRole('button', { name: 'Go back' }));
  expect(mockGoBack).toHaveBeenCalledTimes(1);
});

it('with coach codes off, Contact support is the one cream button', async () => {
  mockCoachlessEnabled = false;
  const v = await render(<MessagesScreen />);
  expect(css(await v.findByTestId('messages-no-coach-support')).backgroundColor).toBe(lightTokens.textOnAccent);
  expect(v.queryByTestId('messages-no-coach-code')).toBeNull();
});
