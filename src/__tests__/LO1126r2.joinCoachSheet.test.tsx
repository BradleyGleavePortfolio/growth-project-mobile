/**
 * LO lens, round 2: a client without a coach taps "Join a coach" (the plans page, or the sheet over a locked page). That
 * opens Messages with openCoachCode, and the page opens the code sheet. The app's own useCurrentUser is used here: it
 * answers null on the first render and the person a moment later. Green at main 24590b8e and at d707764b.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

const mockList = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: [] })), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() },
  messagesApi: {
    list: (...a: unknown[]) => mockList(...a),
    coachReview: jest.fn(async () => ({ data: { coachReviewedAt: null } })),
    send: jest.fn(),
    markRead: jest.fn(async () => ({ data: {} })),
  },
  profileApi: { get: jest.fn(async () => ({ data: {} })) },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../hooks/useFeatureFlags', () => ({
  useFeatureFlags: () => ({ flags: { messaging_core_v2: false, coachless_home: true } }),
}));
jest.mock('../lib/userCache', () => ({
  ...jest.requireActual('../lib/userCache'),
  readUserCache: jest.fn(async () => ({ id: 'client-1', email: 'client@example.org', role: 'student' })),
}));
jest.mock('../hooks/useBlockedUsersHydration', () => ({
  useBlockedUsersHydration: () => ({ serverHydrationComplete: true }),
}));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('expo-clipboard', () => ({ setStringAsync: jest.fn(async () => undefined) }));
jest.mock('../components/coachless/CoachCodeSheet', () => {
  const { Text } = jest.requireActual('react-native');
  return () => <Text testID="code-sheet">Coach code sheet</Text>;
});

import MessagesScreen from '../screens/client/MessagesScreen';

const Stack = createNativeStackNavigator();
const Blank = () => null;

it('Join a coach opens the code sheet, and it stays open once the person is known', async () => {
  mockList.mockRejectedValue({ response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } });
  const nav = createNavigationContainerRef();
  const page = await render(
    <NavigationContainer ref={nav}>
      <Stack.Navigator>
        <Stack.Screen name="HomeMain" component={Blank} />
        <Stack.Screen name="Messages" component={MessagesScreen} />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await act(async () => { nav.navigate('Messages' as never, { openCoachCode: true } as never); });
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(page.getByText('No coach connected')).toBeTruthy();
  expect(page.queryByTestId('code-sheet')).toBeTruthy();
});
