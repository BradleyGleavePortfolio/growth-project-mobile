/**
 * FWC-SAFE-128 U10: the backend runs the community content filter on a chosen
 * leaderboard display name and answers 422 `community.content.rejected` with
 * its own message. The screens show that message, so the client knows to pick
 * another name instead of retrying the same one; any other failure keeps the
 * generic retry copy.
 */
import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { lightTokens } from '../theme/tokens';
import { getLeaderboard, setLeaderboardOptIn, type LeaderboardResponse } from '../services/leaderboardApi';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '../services/queryClient';

const mockTheme = { semanticColors: lightTokens };
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => mockTheme }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'self', coach_id: 'coach' }) }));
jest.mock('../services/leaderboardApi', () => ({ getLeaderboard: jest.fn(), setLeaderboardOptIn: jest.fn() }));
jest.mock('@react-navigation/native', () => {
  const nav = {
    navigate: () => {}, goBack: () => {}, isFocused: () => true, getState: () => ({ index: 1 }), canGoBack: () => true, addListener: () => () => {},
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

const REJECTED =
  'This display name was not saved because it appears to contain abusive or explicit language. Choose another name.';
function rejectedName(): Error {
  return Object.assign(new Error('Request failed with status code 422'), {
    isAxiosError: true,
    response: {
      status: 422,
      data: { error: 'content_rejected', code: 'community.content.rejected', message: REJECTED },
    },
  });
}
const api = { get: jest.mocked(getLeaderboard), save: jest.mocked(setLeaderboardOptIn) };
function board(optedIn: boolean): LeaderboardResponse {
  return {
    entries: optedIn ? [{ rank: 1, userId: 'self', displayName: 'Dana', combinedScore: 72, weekDelta: null, isRequester: true }] : [],
    selfRank: optedIn ? 1 : null,
    viewer: { is_opted_in: optedIn, rank: optedIn ? 1 : null, score: optedIn ? 72 : null },
  };
}
beforeEach(() => {
  jest.clearAllMocks();
  api.get.mockResolvedValue(board(true));
  api.save.mockResolvedValue({ success: true, enabled: true });
});

// LEADERBOARD-M, "I picked mockups for leaderboards/challenges" (#DYN-E103): the page has no name field any more. A name the
// server still refuses keeps its reason, on the card itself, with the button and the way to Board settings in place.
it('"I picked mockups for leaderboards/challenges": a refused name shows the reason from the server, not a generic retry', async () => {
  api.get.mockResolvedValue(board(false));
  api.save.mockRejectedValueOnce(rejectedName());
  await render(<LeaderboardScreen />);
  await fireEvent.press(await screen.findByTestId('leaderboard-opt-in-button'));
  expect(await screen.findByText(REJECTED)).toBeTruthy();
  expect(screen.queryByText('Could not save your preference. Try again.')).toBeNull();
  expect(screen.getByTestId('leaderboard-save-error').props.accessibilityLiveRegion).toBe('polite');
  expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
  expect(screen.getByTestId('leaderboard-settings-link')).toBeTruthy();
  // A second try takes the reason away and goes through.
  api.get.mockResolvedValue(board(true));
  await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
  expect(await screen.findByTestId('leaderboard-self-hero')).toBeTruthy();
  expect(screen.queryByText(REJECTED)).toBeNull();
});

it('the board: any other failure to share keeps the generic words, and nothing is shown as shared', async () => {
  api.get.mockResolvedValue(board(false));
  api.save.mockRejectedValueOnce(Object.assign(new Error('500'), { response: { status: 500, data: {} } }));
  await render(<LeaderboardScreen />);
  await fireEvent.press(await screen.findByTestId('leaderboard-opt-in-button'));
  expect(await screen.findByText('Could not save your preference. Try again.')).toBeTruthy();
  expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
  expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
});

// LEADERBOARD-SETTINGS-M, "I picked mockups for leaderboards/challenges" (#DYN-E103): the picked page saves a name when the field is left, with no button.
const openSettings = () => {
  Object.assign(jest.requireMock('@react-navigation/native'), { usePreventRemove: () => {} });
  return render(<QueryClientProvider client={queryClient}><LeaderboardSettingsScreen /></QueryClientProvider>);
};
const leaveField = () => fireEvent(screen.getByTestId('leaderboard-settings-name-input'), 'blur');

it('settings: a refused name shows the reason and keeps the typed name for editing', async () => {
  api.save.mockRejectedValueOnce(rejectedName());
  await openSettings();
  await fireEvent.changeText(await screen.findByTestId('leaderboard-settings-name-input'), 'kys');
  await leaveField();
  expect(await screen.findByText(REJECTED)).toBeTruthy();
  expect(screen.getByTestId('leaderboard-settings-name-input').props.value).toBe('kys');
});

it('settings: turning back on with a refused name reverts the switch and says why', async () => {
  await openSettings();
  await fireEvent.changeText(await screen.findByTestId('leaderboard-settings-name-input'), 'kys');
  await fireEvent(screen.getByTestId('leaderboard-opt-in-switch'), 'change', { nativeEvent: { value: false } });
  await waitFor(() => expect(api.save).toHaveBeenLastCalledWith({ enabled: false, displayName: undefined }));
  await waitFor(() => expect(screen.getByTestId('leaderboard-opt-in-switch').props.disabled).toBe(false));
  api.save.mockRejectedValueOnce(rejectedName());
  await fireEvent(screen.getByTestId('leaderboard-opt-in-switch'), 'change', { nativeEvent: { value: true } });
  expect(await screen.findByText(REJECTED)).toBeTruthy();
  expect(api.save).toHaveBeenLastCalledWith({ enabled: true, displayName: 'kys' });
  expect(screen.getByTestId('leaderboard-opt-in-switch').props.value).toBe(false);
});

it('any other failure keeps the generic retry copy', async () => {
  api.save.mockRejectedValueOnce(Object.assign(new Error('500'), { response: { status: 500, data: {} } }));
  await openSettings();
  await fireEvent.changeText(await screen.findByTestId('leaderboard-settings-name-input'), 'Dana T.');
  await leaveField();
  expect(await screen.findByText('Could not save your display name. Try again.')).toBeTruthy();
});
