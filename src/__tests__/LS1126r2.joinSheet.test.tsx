/**
 * LS-1126 round 2: a client with no coach taps Join a coach outside the chat (the food gate, Packages, the paywall).
 * Messages opens with the code sheet. The signed-in person is read from the phone, as in the app: the first draw has none.
 */
import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: new Proxy({}, { get: () => '#000000' }),
  semanticColors: jest.requireActual('../theme/tokens').lightTokens,
}) }));
jest.mock('../storage/mmkv', () => {
  const kept = (k: string) => (k === 'auth.user_data' ? JSON.stringify({ id: 'client-1', email: 'c@example.com', role: 'student' }) : undefined);
  const store = { getString: () => undefined, getStringAsync: async (k: string) => kept(k), set: async () => undefined, delete: async () => undefined, getAllKeys: async () => [] };
  return { prefsStorage: store, cacheStorage: { ...store, getStringAsync: async () => undefined } };
});
const mockList = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: [] })), post: jest.fn(), delete: jest.fn() },
  messagesApi: { list: (...a: unknown[]) => mockList(...a), coachReview: async () => ({ data: { coachReviewedAt: null } }), send: jest.fn(), markRead: async () => ({ data: {} }) },
  profileApi: { get: async () => ({ data: {} }) },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../hooks/useFeatureFlags', () => ({ useFeatureFlags: () => ({ flags: { messaging_core_v2: true, coachless_home: true } }) }));
jest.mock('../hooks/useBlockedUsersHydration', () => ({ useBlockedUsersHydration: () => ({ serverHydrationComplete: true }) }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../components/coachless/CoachCodeSheet', () => {
  const RN = jest.requireActual('react-native');
  return () => <RN.Text testID="join-sheet">Coach code sheet</RN.Text>;
});

import MessagesScreen from '../screens/client/MessagesScreen';

const Stack = createNativeStackNavigator();
function Gate({ navigation }: { navigation: { navigate: (name: string, params?: object) => void } }) {
  return <Pressable accessibilityLabel="Join" onPress={() => navigation.navigate('Messages', { openCoachCode: true })}><Text>gate</Text></Pressable>;
}
const App = () => (
  <NavigationContainer>
    <Stack.Navigator>
      <Stack.Screen name="Gate" component={Gate as never} />
      <Stack.Screen name="Messages" component={MessagesScreen} />
    </Stack.Navigator>
  </NavigationContainer>
);
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

it('Join a coach from outside the chat: Messages opens with the code sheet, and it stays', async () => {
  mockList.mockRejectedValue({ response: { status: 409, data: { code: 'NO_COACH_ASSIGNED' } } });
  const u = await render(<App />);
  await fireEvent.press(u.getByLabelText('Join'));
  await settle();
  expect(u.getByText('No coach connected')).toBeTruthy();
  expect(u.queryByTestId('join-sheet')).toBeTruthy();
});
