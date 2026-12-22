/**
 * CLIENT-NAME-2-M: the contact page of a coach with no saved name. The chat passes the words "Your Coach" where the
 * name belongs, and the page's button took the first word of them: "Block Your". It says "Block your coach" now, and
 * "Unblock your coach" after a block. A real name keeps its first word.
 */
import React from 'react';
import { act, render, screen } from '@testing-library/react-native';
import ContactView from '../screens/messaging/ContactView';
import { useBlockedUsersStore } from '../store/blockedUsersStore';

let mockName = '';
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({ goBack: jest.fn(), navigate: jest.fn() }),
  useRoute: () => ({ params: { contactId: 'k1', displayName: mockName, role: 'coach' } }),
}));
jest.mock('../storage/mmkv', () => ({
  prefsStorage: { getString: () => undefined, getStringAsync: async () => undefined, set: async () => undefined, delete: async () => undefined },
}));
jest.mock('../services/queryClient', () => {
  const { QueryClient } = jest.requireActual('@tanstack/react-query');
  return { queryClient: new QueryClient() };
});
jest.mock('../api/messagesApi', () => ({ messagesModerationApi: { block: jest.fn(), unblock: jest.fn() } }));
jest.mock('../ui/haptics/haptics.service', () => ({ HapticService: { heavyImpact: jest.fn(), error: jest.fn() } }));
jest.mock('../lib/analytics', () => ({ track: jest.fn() }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'me' }) }));
jest.mock('../theme/ThemeProvider', () => {
  const colors = jest.requireActual('../constants/colors').default;
  return { useTheme: () => ({ colors }) };
});

const open = async (name: string, blocked: boolean) => {
  mockName = name;
  await act(async () => {
    await useBlockedUsersStore.getState().reset();
    await useBlockedUsersStore.getState().hydrate('me');
    if (blocked) await useBlockedUsersStore.getState().block({ id: 'k1', displayName: name, role: 'coach' });
  });
  await render(<ContactView />);
};

it.each(['Your Coach', 'Your coach'])('a coach passed as "%s": Block your coach, then Unblock your coach', async (name) => {
  await open(name, false);
  expect(screen.getByText('Block your coach')).toBeTruthy();
  await screen.unmount();
  await open(name, true);
  expect(screen.getByText('Unblock your coach')).toBeTruthy();
  expect(screen.queryByText(/^(Block|Unblock) Your/)).toBeNull();
});

it('t3: a real name keeps its first word', async () => {
  await open('Sam Carter', false);
  expect(screen.getByText('Block Sam')).toBeTruthy();
  await screen.unmount();
  await open('Sam Carter', true);
  expect(screen.getByText('Unblock Sam')).toBeTruthy();
});
