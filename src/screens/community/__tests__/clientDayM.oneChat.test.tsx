/**
 * CLIENT-DAY-M point 4: one chat with the coach. The message list of Community, in a real stack, over the real hooks and
 * the real saved person; the network is the stand-in. The own coach's card opens the coach's chat (Messages), as the
 * coach's row on Community home does, and says nothing of messages it does not know.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, useRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, within } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityDm: true, communityTab: true } };
});

import CommunityDmListScreen from '../CommunityDmListScreen';
import { setUserCache } from '../../../lib/userCache';
import { queryClient } from '../../../services/queryClient';
import { answerWith } from '../../../services/__fixtures__/phoneNetwork';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [SPACE, CLIENT, COACH, MEMBER] = [uuid(1), uuid(10), uuid(20), uuid(30)];
const HOUR = 3_600_000;
const thread = (other: string, written: boolean) => ({
  thread_id: `${SPACE}:${[CLIENT, other].sort().join(':')}`, workspace_id: SPACE, other_user_id: other,
  created_at: new Date(Date.now() - 48 * HOUR).toISOString(), last_message_at: written ? new Date(Date.now() - HOUR).toISOString() : null,
});
const row = (other: string) => `dm-row-${thread(other, true).thread_id}`;

const Stack = createNativeStackNavigator();
function Leaf() {
  const { name, params } = useRoute();
  return <Text testID="opened">{[name, (params as { recipientId?: string } | undefined)?.recipientId].filter(Boolean).join(' ')}</Text>;
}
async function list(threads: unknown[]) {
  answerWith({
    'GET /community/me': { data: { feature_flag_state: 'enabled', workspace_id: SPACE, membership: null,
      unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } } },
    [`GET /community/workspaces/${SPACE}/dms`]: { data: { threads } },
    'GET /v1/clients/me/coach': { data: { id: COACH, name: 'Sam Carter' } },
  });
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
          {['Messages', 'CommunityDmThread', 'CommunityComposer'].map((name) => <Stack.Screen key={name} name={name} component={Leaf} />)}
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await view.findByText('Sam Carter');
  return view;
}

beforeEach(async () => {
  queryClient.clear();
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: COACH });
});
afterEach(() => queryClient.clear());

it('the coach on top opens the one coach chat, and nothing there says that the two have not written', async () => {
  const view = await list([thread(MEMBER, true)]);
  expect(view.queryByText('No messages yet')).toBeNull();
  await fireEvent.press(view.getByLabelText('Open conversation with Sam Carter'));
  expect((await view.findByTestId('opened')).props.children).toBe('Messages');
});

it('the button of the empty list opens the same chat', async () => {
  const view = await list([]);
  expect(view.queryByText('No messages yet')).toBeNull();
  await fireEvent.press(await view.findByTestId('community-dmlist-empty-action'));
  expect((await view.findByTestId('opened')).props.children).toBe('Messages');
});

it('what the two wrote in Community before is not lost: it is a row with the coach\'s name, and opens as it was', async () => {
  const view = await list([thread(COACH, true), thread(MEMBER, true)]);
  await fireEvent.press(within(view.getByTestId(row(COACH))).getByText('Sam Carter'));
  expect((await view.findByTestId('opened')).props.children).toBe(`CommunityDmThread ${COACH}`);
  await view.unmount();
  const again = await list([thread(COACH, true), thread(MEMBER, true)]);
  await fireEvent.press(again.getByTestId('dm-coach-card'));
  expect((await again.findByTestId('opened')).props.children).toBe('Messages');
});
