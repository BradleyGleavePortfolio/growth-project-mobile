/**
 * LS-1100 round 1, B2: Settings > Blocked users lists GET /users/blocks. The server sends a member's first word and a
 * coach's saved name in full, and an address passes through both, so a client who blocked someone saved as an email
 * address reads it in the row, on the Unblock button's spoken label and in the question it asks. The Community list of
 * the same people (CommunitySafety) is fixed in this PR; this one is not.
 */
import React from 'react';
import { Alert } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ goBack: jest.fn() }) }));
jest.mock('../storage/mmkv', () => {
  const m = new Map<string, string>();
  return { prefsStorage: { getString: (k: string) => m.get(k), getStringAsync: async (k: string) => m.get(k),
    set: async (k: string, v: string) => void m.set(k, v), delete: async (k: string) => void m.delete(k) } };
});
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'user-1' }) }));
jest.mock('../theme/ThemeProvider', () => {
  const colors = jest.requireActual('../constants/colors').default;
  const { lightTokens } = jest.requireActual('../theme/tokens');
  return { useTheme: () => ({ colors, semanticColors: lightTokens }) };
});

import api from '../services/api';
import BlockedUsersScreen from '../screens/settings/BlockedUsersScreen';
import { useBlockedUsersStore } from '../store/blockedUsersStore';

const list = (displayName: string) =>
  jest.mocked(api.get).mockResolvedValue({ data: [{ blockedId: 'k1', displayName, blockedAt: '2026-12-01T10:00:00.000Z' }] });

beforeEach(async () => { await act(async () => { await useBlockedUsersStore.getState().reset(); }); });

it('a blocked person saved as an address is never drawn, spoken or asked about by it', async () => {
  const asked = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  list('kim.lee@example.org');
  await render(<BlockedUsersScreen />);
  const unblock = await screen.findByLabelText(/^Unblock /);
  await fireEvent.press(unblock);
  expect(String(asked.mock.calls[0]?.[0])).not.toMatch(/@/);
  expect(screen.queryByText(/@/)).toBeNull();
  expect(screen.queryByLabelText(/@/)).toBeNull();
  asked.mockRestore();
});

it('t3: a real name is drawn as before', async () => {
  list('Sam Carter');
  await render(<BlockedUsersScreen />);
  expect(await screen.findByText('Sam Carter')).toBeTruthy();
});
