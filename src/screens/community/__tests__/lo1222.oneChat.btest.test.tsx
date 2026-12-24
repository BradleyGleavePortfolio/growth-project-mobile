/** LO seat, round 1: a new client's first message to the coach, through the real list and the real chat page. */
import React from 'react';
import { Pressable, Text } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn(), addBreadcrumb: jest.fn() }));
jest.mock('../../../services/realtime', () => ({ ...jest.requireActual('../../../services/realtime'), subscribeToMessages: () => () => undefined }));
jest.mock('../../../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../../../components/coachless/CoachCodeSheet', () => () => null);
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityDm: true, communityTab: true } };
});

import CommunityDmListScreen from '../CommunityDmListScreen';
import MessagesScreen from '../../client/MessagesScreen';
import { setUserCache } from '../../../lib/userCache';
import { queryClient } from '../../../services/queryClient';
import { answerWith, asked } from '../../../services/__fixtures__/phoneNetwork';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [SPACE, CLIENT, COACH] = [uuid(1), uuid(10), uuid(20)];
type Row = { id: string; sender_id: string; client_id: string; coach_id: string; body: string; created_at: string; read_at: null };
let chat: Row[];
const write = (body: string) => {
  const row: Row = { id: uuid(100 + chat.length), sender_id: CLIENT, client_id: CLIENT, coach_id: COACH, body, created_at: new Date().toISOString(), read_at: null };
  chat.unshift(row);
  return row;
};
const Stack = createNativeStackNavigator();
type Nav = { navigation: { navigate: (n: string) => void; goBack: () => void } };
const Home = ({ navigation }: Nav) => (<>
  <Pressable testID="door-list" onPress={() => navigation.navigate('CommunityDmList')}><Text>list</Text></Pressable>
  <Pressable testID="door-coach" onPress={() => navigation.navigate('Messages')}><Text>coach</Text></Pressable>
</>);
const settled = () => act(async () => { for (let i = 0; i < 20; i += 1) await new Promise((r) => setTimeout(r, 0)); });
let nav: { goBack: () => void };

async function community() {
  answerWith({
    'GET /community/me': { data: { feature_flag_state: 'enabled', workspace_id: SPACE, membership: null,
      unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } } },
    [`GET /community/workspaces/${SPACE}/dms`]: { data: { threads: [] } },
    'GET /messages': () => ({ data: [...chat] }),
    'POST /messages': (body) => ({ status: 201, data: write((body as { body: string }).body) }),
    'POST /messages/read': { data: {} },
    'GET /users/blocks': { data: { blocked: [] } },
    'GET /me/feature-flags': { data: { flags: {} } },
    'GET /v1/clients/me/coach': { data: { id: COACH, name: 'Sam Carter' } },
  });
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer ref={(r) => { if (r) nav = r as unknown as { goBack: () => void }; }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="CommunityTab" component={Home as never} />
          <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
          <Stack.Screen name="Messages" component={MessagesScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await settled();
  return view;
}
type View = Awaited<ReturnType<typeof community>>;
const back = async () => { await act(async () => { nav.goBack(); }); await settled(); };
const say = async (view: View, text: string) => {
  await waitFor(() => expect(view.getByPlaceholderText('Type a message...')).toBeTruthy());
  await fireEvent.changeText(view.getByPlaceholderText('Type a message...'), text);
  await fireEvent.press(view.getByLabelText('Send message'));
  await settled();
  expect(chat[0]?.body).toBe(text);
};

beforeEach(async () => {
  queryClient.clear();
  chat = [];
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: COACH });
});
afterEach(() => queryClient.clear());

it('A1: list, the card, a first message, back: it reached the coach chat and the list says so', async () => {
  const view = await community();
  await fireEvent.press(view.getByTestId('door-list'));
  await waitFor(() => expect(view.getByText('No conversations yet')).toBeTruthy());
  await fireEvent.press(view.getByTestId('dm-coach-card'));
  await settled();
  await say(view, 'Hello Sam');
  expect(asked.filter((a) => a === 'POST /messages')).toHaveLength(1);
  await back();
  await waitFor(() => expect(view.getByText('Active now')).toBeTruthy());
  expect(view.queryByText('No messages yet')).toBeNull();
  expect(view.queryByText('No conversations yet')).toBeNull();
});

it('A2: a look at the list, back, the coach row, a first message, back, the list again: never "No messages yet"', async () => {
  const view = await community();
  await fireEvent.press(view.getByTestId('door-list'));
  await waitFor(() => expect(view.getByText('No conversations yet')).toBeTruthy());
  await back();
  await fireEvent.press(view.getByTestId('door-coach'));
  await settled();
  await say(view, 'Hello Sam');
  await back();
  await fireEvent.press(view.getByTestId('door-list'));
  await settled();
  expect(view.getByTestId('dm-coach-card')).toBeTruthy();
  expect(view.queryByText('No conversations yet')).toBeNull();
  expect(view.queryByText('No messages yet')).toBeNull();
});
