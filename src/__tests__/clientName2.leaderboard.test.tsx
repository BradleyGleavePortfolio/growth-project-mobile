/**
 * LS-1100 round 1, B1: the Leaderboard (a row on every coached client's Community home and drawer) draws the name
 * GET /me/leaderboard sends. For a client who signed up with no name and never typed a public one, the server sends the
 * saved name, and that is the email address: every other opted-in client reads it, and a screen reader speaks it.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { lightTokens } from '../theme/tokens';
import api from '../services/api';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';

const mockTheme = { semanticColors: lightTokens };
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => mockTheme }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'self', coach_id: 'coach' }) }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext(undefined),
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  SafeAreaInsetsContext: jest.requireActual('react').createContext(null),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const row = (rank: number, userId: string, displayName: string) =>
  ({ rank, userId, displayName, combinedScore: 90 - rank, weekDelta: null, isRequester: userId === 'self' });
const board = (theirs: string) => ({
  entries: [row(1, 'other', theirs), row(2, 'self', 'Dana T.')],
  selfRank: 2, viewer: { is_opted_in: true, rank: 2, score: 88 },
});

it.each(['kim.lee@example.org', 'x7k2q9@privaterelay.example.org'])(
  'another client saved as "%s" is never drawn or spoken as an address',
  async (saved) => {
    jest.mocked(api.get).mockResolvedValue({ data: board(saved) });
    await render(<LeaderboardScreen />);
    expect(await screen.findByText('Dana T.')).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(screen.queryByLabelText(/@/)).toBeNull();
  },
);

it('turning the leaderboard off and on again never saves the address as the public name', async () => {
  const mine = board('Kim L.');
  mine.entries[1] = row(2, 'self', 'dana@example.org');
  jest.mocked(api.get).mockResolvedValue({ data: mine });
  jest.mocked(api.post).mockResolvedValue({ data: { success: true, enabled: true } });
  await render(<LeaderboardSettingsScreen />);
  const toggle = await screen.findByTestId('leaderboard-opt-in-switch');
  await act(async () => { fireEvent(toggle, 'valueChange', false); });
  await act(async () => { fireEvent(screen.getByTestId('leaderboard-opt-in-switch'), 'valueChange', true); });
  await waitFor(() => expect(api.post).toHaveBeenCalledTimes(2));
  expect(JSON.stringify(jest.mocked(api.post).mock.calls)).not.toMatch(/@/);
});

it('t3: a real name is drawn as before', async () => {
  jest.mocked(api.get).mockResolvedValue({ data: board('Kim L.') });
  await render(<LeaderboardScreen />);
  expect(await screen.findByText('Kim L.')).toBeTruthy();
});
