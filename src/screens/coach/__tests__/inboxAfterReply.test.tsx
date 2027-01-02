/**
 * COACH-MENDS-M 4: a chat opened from Home puts the list under it (`initial: false`), and the list reads at once. After
 * the reply, Back shows the list: it reads again, so the count and the last line are the new ones. A list that opens by
 * itself still reads once. The real stack, the real query client; the server is played.
 */
import React from 'react';
import { Text } from 'react-native';
import { act, render, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import api from '../../../services/api';
import CoachInboxV2 from '../CoachInboxV2';

jest.mock('../../../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../../../theme/tokens').lightTokens }),
}));
jest.mock('../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn() } }));
jest.mock('../../../tutorial/tutorialEvents', () => ({ emitTutorialSignal: jest.fn() }));
jest.mock('../broadcasts/BroadcastsEntry', () => ({ BroadcastsEntry: () => null }));
jest.mock('../CommunityReportsEntry', () => ({ CommunityReportsEntry: () => null }));
jest.mock('../../../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../../../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'coach-1' }) }));
jest.mock('../../../store/coachStore', () => ({ useCoachStore: () => ({ clients: [], loadClients: jest.fn() }) }));

const get = api.get as jest.Mock;
let unread = 2;
const inboxReads = () => get.mock.calls.filter(([url]) => String(url).startsWith('/coach/messages/inbox')).length;
beforeEach(() => {
  unread = 2;
  get.mockReset().mockImplementation(async (url: string) => (String(url).startsWith('/coach/messages/inbox') ? { data: {
    items: [{
      thread_id: 't', kind: 'coach_client', coach_id: 'coach-1', client_id: 'client-1', counterpart: { user_id: 'client-1', display_name: 'Ana Ruiz' },
      last_message: { id: 'm', sender_id: unread ? 'client-1' : 'coach-1', is_mine: !unread, kind: 'text', preview: unread ? 'Can we move Friday' : 'Friday at ten works', created_at: '2026-10-05T10:00:00.000Z', edited: false },
      unread_count: unread, muted: false, muted_until: null, pinned: false, blocked_by_me: false, last_activity_at: '2026-10-05T10:00:00.000Z',
    }],
    next_cursor: null, total_unread: unread,
  } } : { data: {} }));
});

type Params = { Inbox: undefined; Chat: undefined };
const Stack = createNativeStackNavigator<Params>();
const ref = createNavigationContainerRef<Params>();
const List = () => <CoachInboxV2 onFeatureDisabled={jest.fn()} />;
const open = (routes: (keyof Params)[]) => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })}>
    <NavigationContainer ref={ref} initialState={{ index: routes.length - 1, routes: routes.map((name) => ({ name })) }}>
      <Stack.Navigator><Stack.Screen name="Inbox" component={List} /><Stack.Screen name="Chat">{() => <Text>Chat</Text>}</Stack.Screen></Stack.Navigator>
    </NavigationContainer>
  </QueryClientProvider>,
);

it('Back from a chat opened over the list shows the new count and the new last line', async () => {
  const view = await open(['Inbox', 'Chat']);
  await waitFor(() => expect(view.queryByText('Can we move Friday', { includeHiddenElements: true })).toBeTruthy());
  unread = 0; // the coach reads and replies in the chat
  await act(async () => { ref.goBack(); });
  await waitFor(() => expect(view.queryByText('You: Friday at ten works')).toBeTruthy());
  expect(view.getByLabelText('Open messages with Ana Ruiz')).toBeTruthy();
});

it('a list that opens by itself reads once', async () => {
  const view = await open(['Inbox']);
  await waitFor(() => expect(view.queryByText('Can we move Friday')).toBeTruthy());
  expect(inboxReads()).toBe(1);
});
