/**
 * CLIENT-NAME-2-M: the Leaderboard (a row on every coached client's Community home and drawer). For a client who
 * signed up with no name and never typed a public one, GET /me/leaderboard sends the saved name, and that can be an
 * email address. The row and what a screen reader says read "Member" then, the server's own word for no name.
 *
 * The settings page reads the same list for the person's own name. With no real name the box stays empty, so turning
 * the switch on sends no name; else "Member", or the address, would be saved for good as the chosen public name.
 */
import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { lightTokens } from '../theme/tokens';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';

const mockTheme = { semanticColors: lightTokens };
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => mockTheme }));
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ id: 'self', coach_id: 'coach' }) }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext(undefined),
  useNavigation: () => ({}), useFocusEffect: () => {}, StackActions: {},
}));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  SafeAreaInsetsContext: jest.requireActual('react').createContext(null),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const ADDRESS = 'kim.lee@example.org';
const RELAY = 'x7k2q9@privaterelay.example.org';
const row = (rank: number, userId: string, displayName: string) =>
  ({ rank, userId, displayName, combinedScore: 90 - rank, weekDelta: null, isRequester: userId === 'self' });
const board = (theirs: string, mine = 'Dana T.') => ({
  entries: [row(1, 'other', theirs), row(2, 'self', mine)],
  selfRank: 2, viewer: { is_opted_in: true, rank: 2, score: 88 },
});

beforeEach(() => {
  jest.mocked(api.get).mockReset();
  jest.mocked(api.post).mockReset().mockResolvedValue({ data: { success: true, enabled: true } });
});

describe('the board', () => {
  it.each([ADDRESS, RELAY, '', '   '])('another client saved as "%s" is drawn and spoken as Member', async (saved) => {
    jest.mocked(api.get).mockResolvedValue({ data: board(saved) });
    await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
    const theirs = await screen.findByTestId('leaderboard-row-other');
    expect(within(theirs).getByText('Member')).toBeTruthy();
    expect(theirs.props.accessibilityLabel).toBe('Rank 1, Member, score 89 of 100');
    expect(screen.getByText('Dana T.')).toBeTruthy();
    expect(screen.queryByText(/@/)).toBeNull();
    expect(screen.queryByLabelText(/@/)).toBeNull();
  });

  it('the person\'s own row, saved as an address, is drawn and spoken as Member', async () => {
    jest.mocked(api.get).mockResolvedValue({ data: board('Kim L.', ADDRESS) });
    await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
    const mine = await screen.findByTestId('leaderboard-self-row');
    expect(within(mine).getByText('Member')).toBeTruthy();
    expect(mine.props.accessibilityLabel).toBe('Rank 2, you, Member, score 88 of 100');
  });

  it.each(['Kim L.', 'Kim  Lee', 'Sam @ TGP'])('t3: the real name "%s" is drawn and spoken letter for letter', async (name) => {
    jest.mocked(api.get).mockResolvedValue({ data: board(name) });
    await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
    const theirs = await screen.findByTestId('leaderboard-row-other');
    expect(within(theirs).getByText(name, { normalizer: (t: string) => t })).toBeTruthy();
    expect(theirs.props.accessibilityLabel).toBe(`Rank 1, ${name}, score 89 of 100`);
  });
});

describe('the settings page', () => {
  // LEADERBOARD-SETTINGS-M, "I picked mockups for leaderboards/challenges" (#DYN-E103): the picked page saves a name when the field is left, with no button.
  beforeEach(() => { Object.assign(jest.requireMock('@react-navigation/native'), { usePreventRemove: () => {} }); });
  const leaveBox = () => fireEvent(nameBox(), 'blur');
  const nameBox = () => screen.getByTestId('leaderboard-settings-name-input');
  const open = async (mine: string) => {
    jest.mocked(api.get).mockResolvedValue({ data: board('Kim L.', mine) });
    await render(<QueryClientProvider client={queryClient}><LeaderboardSettingsScreen /></QueryClientProvider>);
    await screen.findByTestId('leaderboard-settings-name-input');
  };
  const turn = async (on: boolean, saves: number) => {
    await act(async () => { fireEvent(screen.getByTestId('leaderboard-opt-in-switch'), 'valueChange', on); });
    await waitFor(() => expect(api.post).toHaveBeenCalledTimes(saves));
  };
  const saved = () => jest.mocked(api.post).mock.calls.map(([, body]) => body);

  it.each([ADDRESS, RELAY, 'Member', '', '   '])('own name "%s": the box is empty, and the switch off and on sends no name', async (mine) => {
    await open(mine);
    expect(nameBox().props.value).toBe('');
    await leaveBox();
    expect(saved()).toEqual([]); // nothing to save, as for a new person
    await turn(false, 1);
    await turn(true, 2);
    expect(saved()).toEqual([{ enabled: false, displayName: undefined }, { enabled: true, displayName: undefined }]);
    expect(nameBox().props.value).toBe('');
  });

  it('a person with no real name can still type one and save it', async () => {
    await open(ADDRESS);
    await fireEvent.changeText(nameBox(), ' Kim L. ');
    await leaveBox();
    await waitFor(() => expect(saved()).toEqual([{ enabled: true, displayName: 'Kim L.' }]));
  });

  it('t3: a real chosen name loads, and the switch off and on sends it as today', async () => {
    await open('Dana T.');
    expect(nameBox().props.value).toBe('Dana T.');
    await turn(false, 1);
    await turn(true, 2);
    expect(saved()).toEqual([{ enabled: false, displayName: undefined }, { enabled: true, displayName: 'Dana T.' }]);
  });

  it('t3: a real name cleared from the box: leaving it sends no name, as today', async () => {
    await open('Dana T.');
    await fireEvent.changeText(nameBox(), '');
    await leaveBox();
    await waitFor(() => expect(saved()).toEqual([{ enabled: true, displayName: undefined }]));
    await leaveBox();
    expect(saved()).toHaveLength(1); // saved once: left again, there is nothing to save
  });
});
