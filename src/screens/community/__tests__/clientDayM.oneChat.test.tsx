/**
 * CLIENT-DAY-M point 4: one chat with the coach. The message list of Community, in a real stack, over the real hooks and
 * the real saved person; the network is the stand-in. The own coach's card opens the coach's chat (Messages), as the
 * coach's row on Community home does, and its time is that chat's.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, useRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../../config/featureFlags', () => {
  const actual = jest.requireActual('../../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityDm: true, communityTab: true } };
});

import CommunityDmListScreen from '../CommunityDmListScreen';
import { clearUserCache, setUserCache } from '../../../lib/userCache';
import { queryClient, settleAndClearQueryCache } from '../../../services/queryClient';
import { authEvents } from '../../../utils/authEvents';
import { answerWith, type Answer } from '../../../services/__fixtures__/phoneNetwork';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [SPACE, CLIENT, COACH, MEMBER] = [uuid(1), uuid(10), uuid(20), uuid(30)];
const HOUR = 3_600_000;
const thread = (other: string, written: boolean) => ({
  thread_id: `${SPACE}:${[CLIENT, other].sort().join(':')}`, workspace_id: SPACE, other_user_id: other,
  created_at: new Date(Date.now() - 48 * HOUR).toISOString(), last_message_at: written ? new Date(Date.now() - HOUR).toISOString() : null,
});
/** The last of the messages the two wrote in Messages. */
const written = (): Answer => ({ data: [{ id: 'm-9', body: 'See you Thursday', created_at: new Date(Date.now() - 2 * HOUR).toISOString() }] });
const row = (other: string) => `dm-row-${thread(other, true).thread_id}`;

const Stack = createNativeStackNavigator();
function Leaf() {
  const { name, params } = useRoute();
  return <Text testID="opened">{[name, (params as { recipientId?: string } | undefined)?.recipientId].filter(Boolean).join(' ')}</Text>;
}
/** `chat`: what the server has of the one chat with the coach. */
async function list(threads: unknown[], chat: () => Answer | Promise<Answer>) {
  answerWith({
    'GET /community/me': { data: { feature_flag_state: 'enabled', workspace_id: SPACE, membership: null,
      unread: { cohort_messages: 0, dm_messages: 0, mentions: 0 },
      flags: { community_api: true, community_dm: true, community_realtime: false, community_push: true, community_telemetry: false } } },
    [`GET /community/workspaces/${SPACE}/dms`]: { data: { threads } },
    'GET /messages': chat,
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
  await within(await view.findByTestId('dm-coach-card')).findByText('Sam Carter');
  return view;
}

beforeEach(async () => {
  queryClient.clear();
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: COACH });
});
afterEach(() => queryClient.clear());

it('the two have written: the coach on top says when, and opens the one coach chat', async () => {
  const view = await list([thread(MEMBER, false)], written);
  expect(await within(view.getByLabelText('Open conversation with Sam Carter')).findByText('Active 2h ago')).toBeTruthy();
  expect(view.queryAllByText('No messages yet')).toHaveLength(1); // the other person's, with whom there are none
  await fireEvent.press(view.getByLabelText('Open conversation with Sam Carter'));
  expect((await view.findByTestId('opened')).props.children).toBe('Messages');
});

it('the two have written and nobody else has: the list is not called empty', async () => {
  const view = await list([], written);
  await view.findByText('Active 2h ago');
  expect(view.queryByText('No conversations yet')).toBeNull();
});

it('a look at the list, the first message in the chat, the list again: it says when, not "No messages yet" (SMALL-TRUTHS-3-M, 4)', async () => {
  const before = await list([], () => ({ data: [] }));
  await before.findByText('No conversations yet');
  await before.unmount();
  const view = await list([], written);
  expect(await view.findByText('Active 2h ago')).toBeTruthy();
  expect(view.queryByText(/^No (messages|conversations) yet$/)).toBeNull();
});

it.each([['no signal', () => null], ['a server in trouble', () => ({ status: 503 })]])('%s for that one read: nothing is said of messages', async (_name, chat) => {
  const view = await list([], chat);
  await act(async () => { await new Promise((r) => setTimeout(r, 50)); });
  expect(view.queryByText('No messages yet')).toBeNull();
  expect(view.queryByText('No conversations yet')).toBeNull();
});

it('nothing is written yet: the button of the empty list opens the same chat', async () => {
  const view = await list([], () => ({ data: [] }));
  await fireEvent.press(await view.findByTestId('community-dmlist-empty-action'));
  expect((await view.findByTestId('opened')).props.children).toBe('Messages');
});

it('nothing in the chat but some in Community: the coach on top never says "No messages yet"', async () => {
  const view = await list([thread(COACH, true)], () => ({ data: [] }));
  expect(view.getByText('Active 1h ago')).toBeTruthy();
  expect(view.queryByText('No messages yet')).toBeNull();
});

it('what the two wrote in Community before is not lost: it is a row with the coach\'s name, and opens as it was', async () => {
  const view = await list([thread(COACH, true), thread(MEMBER, true)], written);
  await fireEvent.press(within(view.getByTestId(row(COACH))).getByText('Sam Carter'));
  expect((await view.findByTestId('opened')).props.children).toBe(`CommunityDmThread ${COACH}`);
  await view.unmount();
  const again = await list([thread(COACH, true), thread(MEMBER, true)], written);
  await fireEvent.press(again.getByTestId('dm-coach-card'));
  expect((await again.findByTestId('opened')).props.children).toBe('Messages');
});

it('signed out while the chat takes its time: the next client of the same coach never reads the first one\'s time', async () => {
  const answers: Array<(a: Answer) => void> = [];
  const view = await list([], () => new Promise<Answer>((resolve) => { answers.push(resolve); }));
  const nothingSaid = () => { expect(view.queryByText(/^Active /)).toBeNull(); expect(view.queryByText('No messages yet')).toBeNull(); };
  nothingSaid();
  await act(async () => { await settleAndClearQueryCache(); await clearUserCache(); authEvents.emit('logout'); });
  await act(async () => { await setUserCache({ id: uuid(11), email: 'robin@example.com', role: 'student', name: 'Robin Moss', coach_id: COACH }); authEvents.emit('login'); });
  await waitFor(() => expect(answers).toHaveLength(2));
  await act(async () => { answers[0](written()); await new Promise((r) => setTimeout(r, 50)); });
  nothingSaid();
  await act(async () => { answers[1]({ data: [{ id: 'm-1', body: 'Hello', created_at: new Date(Date.now() - 5 * HOUR).toISOString() }] }); });
  expect(await view.findByText('Active 5h ago')).toBeTruthy();
});
