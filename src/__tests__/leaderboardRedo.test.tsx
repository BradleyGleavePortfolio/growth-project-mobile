import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { darkTokens, lightTokens } from '../theme/tokens';
import { getLeaderboard, setLeaderboardOptIn, type LeaderboardResponse } from '../services/leaderboardApi';
import { queryClient } from '../services/queryClient';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';
import { forestPop } from '../theme/tokens';

const mockNavigate = jest.fn();
const mockBack = jest.fn();
const mockTheme = { semanticColors: lightTokens };
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => mockTheme }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'self', coach_id: 'coach' }) }));
jest.mock('../services/leaderboardApi', () => ({ getLeaderboard: jest.fn(), setLeaderboardOptIn: jest.fn() }));
jest.mock('@react-navigation/native', () => {
  const nav = {
    navigate: (...args: string[]) => mockNavigate(...args), goBack: () => mockBack(), isFocused: () => true, getState: () => ({ index: 1 }),
    canGoBack: () => true, addListener: () => () => {},
  };
  return { NavigationContext: jest.requireActual('react').createContext(nav), useNavigation: () => nav, useFocusEffect: () => {}, StackActions: {} };
});
// LEADERBOARD-M: the page also reads the coach's name, the coaching chat and the list of blocked people.
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(async () => ({ data: [], headers: {} })), post: jest.fn() } }));
// Screen (src/ui) reads SafeAreaInsetsContext; null = no provider = zero insets.
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  SafeAreaInsetsContext: jest.requireActual('react').createContext(null),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
const api = { get: jest.mocked(getLeaderboard), save: jest.mocked(setLeaderboardOptIn) };
function board(optedIn = true): LeaderboardResponse {
  return {
    entries: optedIn ? [{ rank: 6, userId: 'self', displayName: 'Dana', combinedScore: 72, weekDelta: null, isRequester: true }] : [],
    selfRank: optedIn ? 6 : null,
    viewer: { is_opted_in: optedIn, rank: optedIn ? 6 : null, score: optedIn ? 72 : null },
  };
}
beforeEach(() => {
  jest.clearAllMocks();
  mockTheme.semanticColors = lightTokens;
  api.get.mockResolvedValue(board());
  api.save.mockResolvedValue({ success: true, enabled: true });
});
// LEADERBOARD-M, "I picked mockups for leaderboards/challenges" (#DYN-E103): the drawn place takes the seat of "Your rank",
// and the own row stands between its two neighbours instead of being stuck at the foot.
it('"I picked mockups for leaderboards/challenges": shows only a computed place, and preserves back, settings and the own row', async () => {
  const other = (n: number) => ({ rank: n, userId: `p${n}`, displayName: `P ${n}`, combinedScore: 90 - n, weekDelta: null, isRequester: false });
  api.get.mockResolvedValue({ ...board(), entries: [1, 2, 3, 4, 5].map(other).concat(board().entries as never) });
  await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
  expect(await screen.findByTestId('leaderboard-self-hero')).toHaveTextContent(/6th.*of 6 sharing/);
  expect(screen.getByTestId('leaderboard-self-hero')).toHaveTextContent(/72 of 100/);
  expect(screen.getByTestId('leaderboard-self-row')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('leaderboard-back'));
  await fireEvent.press(screen.getByTestId('leaderboard-settings-link'));
  expect(mockBack).toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith('LeaderboardSettings');
});
// The name field is gone from this page with the picked drawing; the name is changed behind the sliders (Board settings).
it('"I picked mockups for leaderboards/challenges": keeps sharing and the name reachable without inventing a place', async () => {
  api.get.mockResolvedValue(board(false));
  await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
  await screen.findByTestId('leaderboard-opt-in-card');
  expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
  expect(screen.queryByTestId('leaderboard-display-name-input')).toBeNull();
  await fireEvent.press(screen.getByTestId('leaderboard-settings-link'));
  expect(mockNavigate).toHaveBeenCalledWith('LeaderboardSettings');
  await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
  expect(api.save).toHaveBeenCalledWith({ enabled: true });
});
it('does not show a hero for an opted-in board without a computed rank or score', async () => {
  api.get.mockResolvedValue({ entries: [], selfRank: null, viewer: { is_opted_in: true, rank: null, score: null } });
  await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
  expect(await screen.findByText('Nobody else shares yet.')).toBeTruthy();
  expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
});
it('keeps retry reachable after a leaderboard load failure', async () => {
  api.get.mockRejectedValueOnce(new Error('offline'));
  await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
  await fireEvent.press(await screen.findByLabelText('Retry loading leaderboard'));
  expect(await screen.findByTestId('leaderboard-self-hero')).toBeTruthy();
  expect(api.get).toHaveBeenCalledTimes(2);
});
// LEADERBOARD-SETTINGS-M, "I picked mockups for leaderboards/challenges" (#DYN-E103): the picked page has no "Save name" button, a name is saved when
// the field is left; it says "private" where it said "Hidden", and its greens are the community's own in either palette.
it.each([lightTokens, darkTokens])('"I picked mockups for leaderboards/challenges": Board settings keeps its greens in either palette, and preserves name saving and opt-out', async (palette) => {
  mockTheme.semanticColors = palette;
  Object.assign(jest.requireMock('@react-navigation/native'), { usePreventRemove: () => {} });
  await render(<QueryClientProvider client={queryClient}><LeaderboardSettingsScreen /></QueryClientProvider>);
  const toggle = await screen.findByTestId('leaderboard-opt-in-switch');
  expect(toggle.props.onTintColor).toBe(forestPop.forest);
  expect(toggle.props.tintColor).toBe(forestPop.sageLine);
  expect(screen.queryByText('Nothing. You are private.')).toBeNull();
  await fireEvent.changeText(screen.getByTestId('leaderboard-settings-name-input'), 'Dana T.');
  await fireEvent(screen.getByTestId('leaderboard-settings-name-input'), 'blur');
  await waitFor(() => expect(api.save).toHaveBeenCalledWith({ enabled: true, displayName: 'Dana T.' }));
  await waitFor(() => expect(screen.getByTestId('leaderboard-opt-in-switch').props.disabled).toBe(false));
  await fireEvent(screen.getByTestId('leaderboard-opt-in-switch'), 'change', { nativeEvent: { value: false } });
  await waitFor(() => expect(api.save).toHaveBeenLastCalledWith({ enabled: false, displayName: undefined }));
  expect(await screen.findByText('Nothing. You are private.')).toBeTruthy();
  await fireEvent.press(screen.getByTestId('leaderboard-settings-back'));
  expect(mockBack).toHaveBeenCalled();
});
