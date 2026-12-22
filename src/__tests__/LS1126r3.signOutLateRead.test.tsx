/**
 * LS lens, round 3 of growth-project-mobile#1126, C1 (v1.1): the client signs out while a read of the chat is on its way.
 * Sign-out empties the phone's storage and then says so; the answer that lands after that must not put the chat back.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockPhone = { person: null as { id: string; email: string; role: string } | null };
jest.mock('../lib/userCache', () => ({
  ...jest.requireActual('../lib/userCache'),
  readUserCache: async () => mockPhone.person,
  readUserCacheSync: () => mockPhone.person,
}));
const mockList = jest.fn();
jest.mock('../services/api', () => ({
  __esModule: true,
  default: { get: jest.fn(async () => ({ data: { items: [], blocked: [], next_cursor: null, total_unread: 0 } })), post: jest.fn(async () => ({ data: {} })), delete: jest.fn() },
  messagesApi: { list: () => mockList(), coachReview: async () => ({ data: { coachReviewedAt: null } }), markRead: async () => ({ data: {} }) },
  profileApi: { get: async () => ({ data: {} }) },
}));
jest.mock('../services/realtime', () => ({ subscribeToMessages: () => () => undefined }));
jest.mock('../hooks/useFeatureFlags', () => { const flags = { messaging_core_v2: true }; return { useFeatureFlags: () => ({ flags }) }; });
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));

import MessagesScreen from '../screens/client/MessagesScreen';
import { authEvents } from '../utils/authEvents';

const Stack = createNativeStackNavigator();
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 60)); });

it('a read that comes back after the sign-out does not write the chat to the phone again', async () => {
  mockPhone.person = { id: 'client-1', email: 'client-1@example.org', role: 'student' };
  const rows = [0, 1, 2].map((i) => ({ id: `m${i}`, sender_id: 'coach-9', body: `note ${i}`, created_at: new Date(Date.UTC(2026, 10, 1, 0, i)).toISOString() }));
  const answers: Array<() => void> = [];
  mockList.mockImplementation(() => new Promise((r) => { answers.push(() => r({ data: { messages: rows } })); }));
  await render(<NavigationContainer><Stack.Navigator><Stack.Screen name="Messages" component={MessagesScreen} /></Stack.Navigator></NavigationContainer>);
  await settle();
  expect(answers.length).toBeGreaterThan(0);

  await AsyncStorage.clear(); // services/authActions signOut: the storage first, then the word
  mockPhone.person = null;
  await act(async () => { authEvents.emit('logout'); });
  await act(async () => { answers.forEach((come) => come()); });
  await settle();

  expect((await AsyncStorage.getAllKeys()).filter((k) => k.includes('messages_thread_client_'))).toEqual([]);
});
