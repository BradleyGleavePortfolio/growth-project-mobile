/**
 * CLIENT-DAY-M point 4: one chat with the coach. The message list of Community, in a real stack, over the real hooks and
 * the real saved person; the network is the stand-in. The own coach's card opens the coach's chat (Messages), as the
 * coach's row on Community home does, and its time is that chat's.
 */
import React from 'react';
import { Text } from 'react-native';
import { NavigationContainer, createNavigationContainerRef, useRoute } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, waitFor, within } from '@testing-library/react-native';

jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../services/sentry', () => ({ captureError: jest.fn(), captureErrorWithoutPii: jest.fn(), setSentryUser: jest.fn() }));
jest.mock('../../config/featureFlags', () => {
  const actual = jest.requireActual('../../config/featureFlags');
  return { ...actual, featureFlags: { ...actual.featureFlags, communityDm: true, communityTab: true } };
});

import CommunityDmListScreen from '../../screens/community/CommunityDmListScreen';
import { clearUserCache, patchUserCache, setUserCache } from '../../lib/userCache';
import { queryClient, settleAndClearQueryCache } from '../../services/queryClient';
import { authEvents } from '../../utils/authEvents';
import { answerWith, asked, type Answer } from '../../services/__fixtures__/phoneNetwork';

const uuid = (n: number) => `${String(n).padStart(8, '0')}-0000-4000-8000-000000000000`;
const [SPACE, CLIENT, COACH, MEMBER] = [uuid(1), uuid(10), uuid(20), uuid(30)];
const nav = createNavigationContainerRef();
const HOUR = 3_600_000;
const thread = (other: string, written: boolean) => ({
  thread_id: `${SPACE}:${[CLIENT, other].sort().join(':')}`, workspace_id: SPACE, other_user_id: other,
  created_at: new Date(Date.now() - 48 * HOUR).toISOString(), last_message_at: written ? new Date(Date.now() - HOUR).toISOString() : null,
});
/** The last of the messages the two wrote in Messages. */
const written = (): Answer => ({ data: [{ id: 'm-9', body: 'See you Thursday', created_at: new Date(Date.now() - 2 * HOUR).toISOString() }] });
const row = (other: string) => `dm-row-${thread(other, true).thread_id}`;

let nowCoach: { id: string; name: string } | null = { id: COACH, name: 'Sam Carter' };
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
    'GET /v1/clients/me/coach': () => ({ data: nowCoach }),
  });
  const view = await render(
    <QueryClientProvider client={queryClient}>
      <NavigationContainer ref={nav}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="CommunityDmList" component={CommunityDmListScreen} />
          {['Messages', 'CommunityDmThread', 'CommunityComposer'].map((name) => <Stack.Screen key={name} name={name} component={Leaf} />)}
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  if (nowCoach) await within(await view.findByTestId('dm-coach-card')).findByText(nowCoach.name);
  return view;
}

beforeEach(async () => {
  queryClient.clear();
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee', coach_id: COACH });
});
afterEach(() => queryClient.clear());

const wait = (ms = 60) => act(async () => { await new Promise((r) => setTimeout(r, ms)); });
const COACH_TWO = uuid(21);
const at = (h: number): Answer => ({ data: [{ id: `m-${h}`, body: 'Hi', created_at: new Date(Date.now() - h * HOUR).toISOString() }] });
const read = () => asked.filter((a) => a === 'GET /messages').length;
afterEach(() => { nowCoach = { id: COACH, name: 'Sam Carter' }; });

it('no coach: no card, and the chat is not asked for', async () => {
  nowCoach = null;
  await clearUserCache();
  await setUserCache({ id: CLIENT, email: 'jordan@example.com', role: 'student', name: 'Jordan Lee' });
  const view = await list([thread(MEMBER, true)], () => ({ status: 409, data: { code: 'NO_COACH_ASSIGNED' } }));
  await view.findByTestId(row(MEMBER));
  await wait();
  expect(view.queryByTestId('dm-coach-card')).toBeNull();
  expect(read()).toBe(0);
});

it('the first message written in the chat, then Back: the card no longer says "No messages yet"', async () => {
  let chat = (): Answer => ({ data: [] });
  const view = await list([thread(MEMBER, true)], () => chat());
  await within(view.getByTestId('dm-coach-card')).findByText('No messages yet');
  await fireEvent.press(view.getByTestId('dm-coach-card'));
  await view.findByTestId('opened');
  chat = () => at(0);
  await act(async () => { nav.goBack(); });
  await waitFor(() => expect(within(view.getByTestId('dm-coach-card')).queryByText('Active now')).toBeTruthy());
  expect(within(view.getByTestId('dm-coach-card')).queryByText('No messages yet')).toBeNull();
});

it('blocked after the list has said a time: the time goes with the chat, and nothing is said of none', async () => {
  let chat = (): Answer => at(2);
  const view = await list([], () => chat());
  await view.findByText('Active 2h ago');
  chat = () => ({ data: [], headers: { 'x-conversation-closed': 'blocked_by_you' } });
  await act(async () => { await queryClient.invalidateQueries({ queryKey: ['community', 'home', 'coach-chat-last'] }); });
  await wait();
  expect(view.queryByText(/^Active /)).toBeNull();
  expect(view.queryByText('No messages yet')).toBeNull();
  expect(view.queryByText('No conversations yet')).toBeNull();
});

it('a new coach while the list is open and the first one\'s answer is late: the new name with the new time, and the old thread is not the coach\'s', async () => {
  const answers: Array<(a: Answer) => void> = [];
  const view = await list([thread(COACH, true)], () => new Promise<Answer>((resolve) => { answers.push(resolve); }));
  await waitFor(() => expect(answers).toHaveLength(1));
  nowCoach = { id: COACH_TWO, name: 'Alex Morgan' };
  await act(async () => { await patchUserCache({ coach_id: COACH_TWO }); });
  await waitFor(() => expect(answers).toHaveLength(2));
  await act(async () => { answers[0](at(3)); });
  await wait();
  const card = () => within(view.getByTestId('dm-coach-card'));
  expect(card().queryByText('Active 3h ago')).toBeNull();
  await act(async () => { answers[1]({ data: [] }); });
  await wait();
  expect(card().getByText('Alex Morgan')).toBeTruthy();
  expect(card().getByText('No messages yet')).toBeTruthy();
  expect(within(view.getByTestId(row(COACH))).queryByText('Sam Carter')).toBeNull();
  expect(within(view.getByTestId(row(COACH))).getByText('Active 1h ago')).toBeTruthy();
});

it('the coach goes while the list is open: no card is left with a time', async () => {
  const view = await list([thread(MEMBER, true)], () => at(2));
  await within(view.getByTestId('dm-coach-card')).findByText('Active 2h ago');
  await act(async () => { await patchUserCache({ coach_id: null as unknown as undefined }); });
  await wait();
  expect(view.queryByTestId('dm-coach-card')).toBeNull();
});

it('no coach on the server any more, the phone does not know it yet (409): nothing is said of messages', async () => {
  const view = await list([], () => ({ status: 409, data: { code: 'NO_COACH_ASSIGNED', message: 'x' } }));
  await wait(200);
  expect(view.queryByText('No messages yet')).toBeNull();
  expect(view.queryByText('No conversations yet')).toBeNull();
  expect(view.queryByText(/^Active /)).toBeNull();
});
