/**
 * LEADERBOARD-M: the leaderboard as the owner picked it ("I picked mockups for leaderboards/challenges", #DYN-E103):
 * private until the person agrees, what others would see, then the person's place with the two beside it. The card with a
 * name field and "Opt in", the table with its column heads and the row stuck at the foot are gone with it.
 *
 * Source guards for the settings page and the API stand below, as before.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { Alert, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { forestPop as fp } from '../theme/tokens';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import { getLeaderboard, setLeaderboardOptIn, type LeaderboardEntry, type LeaderboardResponse } from '../services/leaderboardApi';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';

const mockListeners: Record<string, () => void> = {};
const mockNav = {
  navigate: jest.fn(), goBack: jest.fn(), dispatch: jest.fn(), canGoBack: () => true, isFocused: () => true, getState: () => ({ index: 1 }),
  addListener: (name: string, run: () => void) => { mockListeners[name] = run; return () => { delete mockListeners[name]; }; },
};
jest.mock('@react-navigation/native', () => ({
  NavigationContext: jest.requireActual('react').createContext({
    navigate: (...a: unknown[]) => mockNav.navigate(...a), goBack: () => mockNav.goBack(), canGoBack: () => true,
    addListener: (name: string, run: () => void) => mockNav.addListener(name, run),
  }),
  useNavigation: () => mockNav,
  useFocusEffect: (run: () => void) => { jest.requireActual('react').useEffect(run, [run]); },
  StackActions: { popTo: (name: string) => ({ type: 'POP_TO', name }) },
}));
const mockTheme = { semanticColors: jest.requireActual('../theme/tokens').lightTokens, colorScheme: 'light' };
jest.mock('../theme/ThemeProvider', () => ({ useTheme: () => mockTheme }));
jest.mock('../theme/useTheme', () => ({ useTheme: () => mockTheme }));
const mockUser: { current: { id: string; name?: string; email?: string; coach_id?: string } } = { current: { id: 'self' } };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser.current }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock('../services/leaderboardApi', () => ({ getLeaderboard: jest.fn(), setLeaderboardOptIn: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({
  SafeAreaView: jest.requireActual('react-native').View,
  SafeAreaInsetsContext: jest.requireActual('react').createContext(null),
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));

const ROOT = path.resolve(__dirname, '..', '..');
const source = (...p: string[]) => fs.readFileSync(path.join(ROOT, 'src', ...p), 'utf8');
const PARTS_FILE = path.join(ROOT, 'src', 'components', 'community', 'leaderboard', 'BoardParts.tsx');
const PAGE_SRC = () => source('screens', 'client', 'LeaderboardScreen.tsx') + (fs.existsSync(PARTS_FILE) ? fs.readFileSync(PARTS_FILE, 'utf8') : '');
const SETTINGS_SRC = source('screens', 'client', 'LeaderboardSettingsScreen.tsx');
const API_SRC = source('services', 'leaderboardApi.ts');

/** Seven people who share, best first; `me` is the place (1 to 7) of the person who reads the page, 0 for nobody. */
const NAMES = ['Ana P.', 'Ben T.', 'Cole R.', 'Dee W.', 'Eli M.', 'Fay K.', 'Gus H.'];
const SCORES = [91, 84, 78, 70, 66, 51, 40];
function people(me: number, delta: number | null = null, count = 7): LeaderboardEntry[] {
  return NAMES.slice(0, count).map((displayName, i) => ({
    rank: i + 1, userId: i + 1 === me ? 'self' : `p${i + 1}`, displayName: i + 1 === me ? 'Jordan B.' : displayName,
    combinedScore: SCORES[i], weekDelta: i + 1 === me ? delta : 2, isRequester: i + 1 === me,
  }));
}
const shared = (me: number, delta: number | null = null, count = 7): LeaderboardResponse => ({
  entries: people(me, delta, count), selfRank: me, viewer: { is_opted_in: true, rank: me, score: SCORES[me - 1] },
});
const priv = (count = 7): LeaderboardResponse => ({
  entries: people(0, null, count), selfRank: null, viewer: { is_opted_in: false, rank: null, score: 78 },
});

const board = { get: jest.mocked(getLeaderboard), save: jest.mocked(setLeaderboardOptIn) };
let coach: () => Promise<unknown>;
const open = async () => {
  await render(<QueryClientProvider client={queryClient}><LeaderboardScreen /></QueryClientProvider>);
};
const words = () => {
  const out: string[] = [];
  const walk = (n: unknown): void => {
    if (typeof n === 'string') { out.push(n); return; }
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const node = n as { children?: unknown; props?: Record<string, unknown> } | null;
    if (!node) return;
    if (typeof node.props?.accessibilityLabel === 'string') out.push(node.props.accessibilityLabel);
    walk(node.children);
  };
  walk(screen.toJSON());
  return out.join(' ');
};
const styles = () => {
  const out: Array<Record<string, unknown>> = [];
  const walk = (n: unknown): void => {
    if (Array.isArray(n)) { n.forEach(walk); return; }
    const node = n as { children?: unknown; props?: Record<string, unknown> } | null;
    if (!node || typeof node !== 'object') return;
    if (node.props?.style) out.push(StyleSheet.flatten(node.props.style as never) as Record<string, unknown>);
    walk(node.children);
  };
  walk(screen.toJSON());
  return out;
};
const rowNames = () => screen.getAllByLabelText(/^Rank \d+, /).map((r) => r.props.accessibilityLabel);

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  useBlockedUsersStore.setState({ blocked: [], hydrated: true, userId: 'self' });
  mockUser.current = { id: 'self', name: 'Jordan Blake', email: 'jordan@example.org', coach_id: 'coach' };
  coach = async () => ({ data: { name: 'Sam Carter' } });
  jest.mocked(api.get).mockImplementation(async (url: string) => (url === '/v1/clients/me/coach' ? coach() : { data: [], headers: {} }) as never);
  jest.mocked(api.post).mockResolvedValue({ data: { blocked: true, blocked_user_id: 'p1' } } as never);
  board.get.mockReset().mockResolvedValue(priv()); // an answer a case left over never reaches the next one
  board.save.mockReset().mockResolvedValue({ success: true, enabled: true });
});
afterEach(() => { queryClient.clear(); });

describe('LEADERBOARD-M: the page', () => {
  it('no style on the page names a font App.tsx does not load, in any state', async () => {
    const app = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
    const loaded = new Set(/useFonts\(\{([^}]*)\}/.exec(app)![1].match(/\w+_\d+\w+/g));
    expect(loaded.size).toBe(6);
    for (const answer of [priv(), shared(3, 4), shared(1, null, 1)]) {
      board.get.mockResolvedValue(answer);
      await open();
      await screen.findByTestId(answer.viewer.is_opted_in ? 'leaderboard-self-hero' : 'leaderboard-opt-in-card');
      const used = styles().map((s) => s.fontFamily).filter((f) => f && !/ionicons/i.test(String(f)));
      expect(used.length).toBeGreaterThan(4);
      expect(used.filter((f) => !loaded.has(String(f)))).toEqual([]);
      await screen.unmount();
    }
    const named = [...PAGE_SRC().matchAll(/fontFamily:\s*'([^']+)'/g)].map((m) => m[1]);
    expect(named.filter((f) => !loaded.has(f))).toEqual([]);
  });

  it('the bar: Back, Leaderboard, whose clients and the 30 days, and the sliders to Board settings', async () => {
    await open();
    expect(await screen.findByText("Sam's clients, last 30 days")).toBeTruthy();
    expect(StyleSheet.flatten(screen.getByTestId('leaderboard').props.style).backgroundColor).toBe(fp.deep);
    expect(within(screen.getByTestId('leaderboard')).getByText('Leaderboard')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Board settings'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('LeaderboardSettings');
    await fireEvent.press(screen.getByTestId('leaderboard-back'));
    expect(mockNav.goBack).toHaveBeenCalled();
  });

  it.each([
    ['the read fails', async () => { throw new Error('offline'); }],
    ['the coach has no name', async () => ({ data: { name: null } })],
    ['the name saved is an address', async () => ({ data: { name: 'sam@example.org' } })],
  ])('no coach name (%s): "Your coach\'s clients"', async (_what, answer) => {
    coach = answer;
    await open();
    expect(await screen.findByText("Your coach's clients, last 30 days")).toBeTruthy();
    expect(screen.getByText("7 of your coach's clients share a score. Share yours to see the board. You can stop any time.")).toBeTruthy();
  });

  it('a coach I blocked is not named, as on Community Home', async () => {
    useBlockedUsersStore.setState({ blocked: [{ id: 'coach', displayName: 'Sam', blockedAt: '2026-01-01T00:00:00.000Z' }] });
    jest.mocked(api.get).mockImplementation(async (url: string) =>
      (url === '/users/blocks' ? { data: [{ blockedId: 'coach', displayName: 'Sam', blockedAt: '2026-01-01T00:00:00.000Z' }] }
        : url === '/v1/clients/me/coach' ? { data: { name: 'Sam Carter' } } : { data: [], headers: {} }) as never);
    await open();
    expect(await screen.findByText("Your coach's clients, last 30 days")).toBeTruthy();
    expect(words()).not.toMatch(/Sam/);
  });

  it('no coach: a calm page with Back, no board read, no settings and no main button', async () => {
    mockUser.current = { id: 'self', name: 'Jordan Blake' };
    await open();
    expect(within(screen.getByTestId('leaderboard-no-coach')).getByText(
      'The leaderboard ranks clients of the same coach. It opens once a coach adds you to their roster.')).toBeTruthy();
    expect(screen.getByTestId('leaderboard-back')).toBeTruthy();
    expect(screen.queryByLabelText('Board settings')).toBeNull();
    expect(screen.queryByText('Share my place')).toBeNull();
    expect(board.get).not.toHaveBeenCalled();
    expect(api.get).not.toHaveBeenCalled();
  });

  it('waits on three still rows, never on a spinner', async () => {
    board.get.mockReturnValue(new Promise(() => {}));
    await open();
    expect(screen.getByLabelText('Loading leaderboard')).toBeTruthy();
    expect(screen.getByTestId('leaderboard-back')).toBeTruthy();
    expect(JSON.stringify(screen.toJSON())).not.toMatch(/ActivityIndicator/);
  });

  it('pull to refresh and a return from Board settings read the board again, with the page in place', async () => {
    board.get.mockResolvedValue(shared(3));
    await open();
    await screen.findByTestId('leaderboard-self-hero');
    board.get.mockResolvedValue(shared(2));
    await act(async () => { await screen.getByTestId('leaderboard-list').props.refreshControl.props.onRefresh(); });
    expect(board.get).toHaveBeenCalledTimes(2);
    expect(screen.getByText('2nd')).toBeTruthy();
    board.get.mockResolvedValue(priv());
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    expect(await screen.findByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(board.get).toHaveBeenCalledTimes(3);
  });

  it('an older answer that comes late never takes the place of a newer one', async () => {
    let late: (r: LeaderboardResponse) => void = () => {};
    board.get.mockResolvedValueOnce(shared(3));
    await open();
    await screen.findByTestId('leaderboard-self-hero');
    board.get.mockReturnValueOnce(new Promise((r) => { late = r; })).mockResolvedValueOnce(priv());
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    await screen.findByTestId('leaderboard-opt-in-card');
    await act(async () => { late(shared(3)); });
    expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
    expect(words()).not.toMatch(/Ana P\./);
  });
});

describe('LEADERBOARD-M: private', () => {
  it('no name of another person anywhere, in words or for a screen reader, and one main button', async () => {
    await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    for (const name of NAMES) expect(words()).not.toContain(name.split(' ')[0]);
    expect(screen.queryAllByLabelText(/^Rank/)).toEqual([]);
    expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
    expect(styles().filter((s) => s.backgroundColor === fp.forest && s.borderRadius != null)).toHaveLength(1);
  });

  it('says why, what others would see and that weight and money are never ranked, and keeps the own score to itself', async () => {
    await open();
    expect(await screen.findByText('See where you stand')).toBeTruthy();
    expect(await screen.findByText("7 of Sam's clients share a score. Share yours to see the board. You can stop any time.")).toBeTruthy();
    expect(screen.getByText('Others would see')).toBeTruthy();
    const row = within(screen.getByTestId('leaderboard-preview-row'));
    expect(row.getByText('Jordan B.')).toBeTruthy();
    expect(row.getByText('score out of 100')).toBeTruthy();
    expect(screen.getByText('Body weight and money are never ranked.')).toBeTruthy();
    expect(words()).not.toMatch(/78/); // the server sends the score of a private person too
  });

  it.each([
    [1, "1 of Sam's clients shares a score. Share yours to see the board. You can stop any time."],
    [0, 'Share yours to see the board. You can stop any time.'],
  ])('%s sharing: "%s"', async (count, sentence) => {
    board.get.mockResolvedValue(priv(count));
    await open();
    expect(await screen.findByText(sentence)).toBeTruthy();
  });

  it('the own row does not count among those who share, and its name is the one others would see', async () => {
    const answer = shared(3);
    answer.viewer = { is_opted_in: false, rank: null, score: null };
    answer.entries[2].displayName = 'Jo the Rower';
    board.get.mockResolvedValue(answer);
    await open();
    expect(await screen.findByText(/^6 of Sam's clients share a score\./)).toBeTruthy();
    expect(within(screen.getByTestId('leaderboard-preview-row')).getByText('Jo the Rower')).toBeTruthy();
  });

  it.each([
    ['Jordan Blake', 'Jordan B.'], ['  Jordan   van der Berg ', 'Jordan B.'], ['Jordan', 'Jordan'],
    ['jordan@example.org', 'Member'], ['', 'Member'], [undefined, 'Member'],
  ])('the name others would see for "%s" is the server\'s own: "%s"', async (name, seen) => {
    mockUser.current = { ...mockUser.current, name };
    await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    expect(within(screen.getByTestId('leaderboard-preview-row')).getByText(seen)).toBeTruthy();
  });

  it('Share my place agrees with no name of its own, once, and shows the place', async () => {
    await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    let done: () => void = () => {};
    board.save.mockReturnValue(new Promise((r) => { done = () => r({ success: true, enabled: true }); }));
    board.get.mockResolvedValue(shared(3));
    await fireEvent.press(screen.getByText('Share my place'));
    expect(screen.getByTestId('leaderboard-opt-in-button').props.accessibilityState).toMatchObject({ busy: true, disabled: true });
    await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
    await act(async () => { done(); });
    expect(await screen.findByTestId('leaderboard-self-hero')).toBeTruthy();
    expect(board.save.mock.calls).toEqual([[{ enabled: true }]]);
  });

  it('nothing is shared by opening the page, by the links or by leaving', async () => {
    await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    await fireEvent.press(screen.getByText('How the score works'));
    expect(mockNav.navigate).toHaveBeenLastCalledWith('LeaderboardSettings', { at: 'what-counts' });
    await screen.unmount();
    expect(board.save).not.toHaveBeenCalled();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('large text: no word of the card is held to one line, and every tap target is 44 or more', async () => {
    mockUser.current = { ...mockUser.current, name: 'Maximiliana-Josephine Featherstonehaugh' };
    await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    const card = within(screen.getByTestId('leaderboard-opt-in-card'));
    for (const text of ['See where you stand', 'Maximiliana-Josephine F.', 'score out of 100', 'Share my place', 'How the score works']) {
      expect(card.getByText(text).props.numberOfLines).toBeUndefined();
    }
    for (const id of ['leaderboard-opt-in-button', 'leaderboard-how-link', 'leaderboard-settings-link']) {
      const s = StyleSheet.flatten(screen.getByTestId(id).props.style);
      expect(Number(s.minHeight ?? s.height)).toBeGreaterThanOrEqual(44);
    }
  });
});

describe('LEADERBOARD-M: a share whose answer is lost', () => {
  const FAILED = 'Could not save your preference. Try again.';
  const press = async () => {
    await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
  };

  it('the server did save it: the page looks once more by itself and shows the place, not "Could not save"', async () => {
    board.save.mockRejectedValueOnce(new Error('timeout'));
    board.get.mockResolvedValueOnce(priv()).mockResolvedValue(shared(3));
    await press();
    expect(await screen.findByTestId('leaderboard-self-hero')).toBeTruthy();
    expect(words()).not.toContain(FAILED);
    expect(board.get).toHaveBeenCalledTimes(2);
    expect(board.save).toHaveBeenCalledTimes(1);
  });

  it('the server still says private: the words are there before that look, stay after it, and it is one look', async () => {
    let answer: (r: LeaderboardResponse) => void = () => {};
    board.save.mockRejectedValueOnce(new Error('timeout'));
    board.get.mockResolvedValueOnce(priv()).mockReturnValueOnce(new Promise((r) => { answer = r; }));
    await press();
    expect(await screen.findByText(FAILED)).toBeTruthy();
    expect(screen.getByTestId('leaderboard-opt-in-button').props.accessibilityState).toMatchObject({ busy: false, disabled: false });
    expect(screen.queryByTestId('leaderboard-loading')).toBeNull(); // silent: the card stays
    expect(board.get).toHaveBeenCalledTimes(2);
    await act(async () => { answer(priv(4)); });
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(screen.getByText(/^4 of Sam's clients share a score\./)).toBeTruthy();
    expect(board.get).toHaveBeenCalledTimes(2);
  });

  it('that look fails too: the card and its words stay, no error page', async () => {
    board.save.mockRejectedValueOnce(new Error('offline'));
    board.get.mockResolvedValueOnce(priv()).mockRejectedValue(new Error('offline'));
    await press();
    expect(await screen.findByText(FAILED)).toBeTruthy();
    await waitFor(() => expect(board.get).toHaveBeenCalledTimes(2));
    expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(screen.getByText(FAILED)).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-error')).toBeNull();
  });

  // DECISION on #1317, 7 (LS C1 of #1307's step look): that look overtakes a read that shows the three still rows.
  describe.each([['nothing pressed', false], ['Try again pressed', true]])('a pull down failed while the share was on its way, %s', (_what, again) => {
    it.each([
      ['shared', () => Promise.resolve(shared(3)), 'leaderboard-self-hero'],
      ['private', () => Promise.resolve(priv()), 'leaderboard-opt-in-card'],
      ['no answer', () => Promise.reject(new Error('offline')), again ? 'leaderboard-opt-in-card' : 'leaderboard-error'],
    ] as const)('the look says %s: nobody waits for ever', async (_says, look, stands) => {
      let fail: (e: Error) => void = () => {};
      board.save.mockReturnValueOnce(new Promise((_yes, no) => { fail = no; }));
      await press();
      board.get.mockRejectedValueOnce(new Error('offline'));
      await act(async () => { await screen.getByTestId('leaderboard-list').props.refreshControl.props.onRefresh(); });
      let late: (r: LeaderboardResponse) => void = () => {};
      if (again) {
        board.get.mockReturnValueOnce(new Promise((yes) => { late = yes; }));
        await fireEvent.press(screen.getByLabelText('Retry loading leaderboard'));
        expect(screen.getByTestId('leaderboard-loading')).toBeTruthy();
      }
      board.get.mockImplementationOnce(look);
      await act(async () => { fail(new Error('timeout')); });
      expect(screen.queryByTestId('leaderboard-loading')).toBeNull();
      expect(screen.getByTestId(stands)).toBeTruthy();
      if (stands === 'leaderboard-opt-in-card') expect(screen.getByText(FAILED)).toBeTruthy();
      await act(async () => { late(priv(2)); }); // the overtaken read is as old as the board it would bring
      expect(screen.getByTestId(stands)).toBeTruthy();
    });
  });

  it('a refused name is an answer: no second look', async () => {
    board.save.mockRejectedValueOnce(Object.assign(new Error('422'), {
      isAxiosError: true, response: { status: 422, data: { code: 'community.content.rejected', message: 'Choose another name.' } },
    }));
    await press();
    expect(await screen.findByText('Choose another name.')).toBeTruthy();
    expect(board.get).toHaveBeenCalledTimes(1);
  });

  it('an old "Could not save" goes when the page reads again: a pull down, and the way back from Board settings', async () => {
    board.save.mockRejectedValue(new Error('offline'));
    await press();
    await screen.findByText(FAILED);
    await act(async () => { await screen.getByTestId('leaderboard-list').props.refreshControl.props.onRefresh(); });
    expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();

    // Failed here, shared on the settings page, stopped there later: the card says nothing old.
    await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
    await screen.findByText(FAILED);
    await fireEvent.press(screen.getByTestId('leaderboard-settings-link'));
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(screen.queryByText(FAILED)).toBeNull();
  });
});

describe('LEADERBOARD-M: the way back from Board settings', () => {
  /** The shared board stands, Board settings opened over it, and the read of the way back has no answer yet. */
  async function back(): Promise<(r: LeaderboardResponse | Error) => Promise<void>> {
    await fireEvent.press(screen.getByTestId('leaderboard-settings-link'));
    let settle: (r: LeaderboardResponse | Error) => void = () => {};
    board.get.mockReturnValueOnce(new Promise((yes, no) => { settle = (r) => (r instanceof Error ? no(r) : yes(r)); }));
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    return async (r) => { await act(async () => { settle(r); }); };
  }
  const nobody = () => { for (const name of [...NAMES, 'Jordan B.']) expect(words()).not.toContain(name); };

  it('the three still rows stand there, never the old board, until the new answer: stopped is private at once', async () => {
    board.get.mockResolvedValueOnce(shared(3));
    await open();
    await screen.findByTestId('leaderboard-self-hero');
    const answer = await back();
    expect(screen.getByTestId('leaderboard-loading')).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
    expect(words()).not.toMatch(/sharing/);
    nobody();
    await answer(priv());
    expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
    for (const name of NAMES) expect(words()).not.toContain(name);
  });

  it('swiped back with a finger: the old board is gone as soon as Board settings covers it, so nothing old is uncovered', async () => {
    board.get.mockResolvedValueOnce(shared(3));
    await open();
    await screen.findByTestId('leaderboard-self-hero');
    await act(async () => { mockListeners.transitionEnd(); }); // its own way in: the board stays
    expect(screen.getByTestId('leaderboard-self-hero')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('leaderboard-settings-link'));
    await act(async () => { mockListeners.blur(); mockListeners.transitionEnd(); });
    expect(screen.getByTestId('leaderboard-loading')).toBeTruthy();
    nobody();
    expect(board.get).toHaveBeenCalledTimes(1); // it reads on the way back, not under the page
  });

  it('that read fails: the error page names nobody, and Try again reads', async () => {
    board.get.mockResolvedValueOnce(shared(3));
    await open();
    await screen.findByTestId('leaderboard-self-hero');
    const answer = await back();
    await answer(new Error('offline'));
    expect(screen.getByTestId('leaderboard-error')).toBeTruthy();
    nobody();
    await fireEvent.press(screen.getByLabelText('Retry loading leaderboard'));
    expect(await screen.findByTestId('leaderboard-opt-in-card')).toBeTruthy();
  });

  it('stopped and shared again there: the page starts with the place and the two beside it, not with the full board', async () => {
    board.get.mockResolvedValueOnce(shared(3));
    await open();
    await fireEvent.press(await screen.findByTestId('leaderboard-full-link'));
    expect(rowNames()).toHaveLength(7);
    const answer = await back();
    await answer(shared(3));
    expect(rowNames()).toHaveLength(3);
    expect(screen.getByText('Beside you')).toBeTruthy();
  });

  it('stopped on another phone, then shared again here: the place and the two beside it', async () => {
    board.get.mockResolvedValueOnce(shared(3));
    await open();
    await fireEvent.press(await screen.findByTestId('leaderboard-full-link'));
    await act(async () => { await screen.getByTestId('leaderboard-list').props.refreshControl.props.onRefresh(); });
    board.get.mockResolvedValue(shared(3));
    await fireEvent.press(await screen.findByTestId('leaderboard-opt-in-button'));
    await screen.findByTestId('leaderboard-self-hero');
    expect(rowNames()).toHaveLength(3);
  });

  it('shared here, there and back, and neither the save nor the look after it answers: the error page, no endless wait', async () => {
    let fail: (e: Error) => void = () => {};
    board.save.mockReturnValueOnce(new Promise((_yes, no) => { fail = no; }));
    await open();
    await fireEvent.press(await screen.findByTestId('leaderboard-opt-in-button'));
    await back(); // that read has no answer yet, and the look after the failed share overtakes it
    board.get.mockRejectedValueOnce(new Error('offline'));
    await act(async () => { fail(new Error('timeout')); });
    expect(screen.getByTestId('leaderboard-error')).toBeTruthy();
  });

  it('nothing blinks where nothing can be old: another tab and back keeps the board', async () => {
    board.get.mockResolvedValueOnce(shared(3));
    await open();
    await fireEvent.press(await screen.findByTestId('leaderboard-full-link'));
    board.get.mockReturnValueOnce(new Promise(() => {}));
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    expect(screen.queryByTestId('leaderboard-loading')).toBeNull();
    expect(rowNames()).toHaveLength(7);
  });

  // DECISION on #1317, 7 (LO C3): shared there with a chosen name, the old card's button would share again without it.
  it('a private card goes too: no "Share my place" stands between sharing there and the answer', async () => {
    await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    const answer = await back();
    expect(screen.getByTestId('leaderboard-loading')).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-opt-in-button')).toBeNull();
    await answer(shared(3));
    expect(screen.getByTestId('leaderboard-self-hero')).toBeTruthy();
  });

  // DECISION on #1317, 7 (LO C2, LS C2): an answer that comes while that page is open is as old as the board was.
  it.each(['the first read', 'a pull down', 'a share'])('%s is still on its way when the sliders are pressed: its answer brings no name back under that page', async (what) => {
    let settle: (r: LeaderboardResponse) => void = () => {};
    const slow = () => board.get.mockReturnValueOnce(new Promise((yes) => { settle = yes; }));
    let saved: (r: { success: boolean; enabled: boolean }) => void = () => {};
    if (what === 'the first read') slow();
    else board.get.mockResolvedValueOnce(what === 'a share' ? priv() : shared(3));
    await open();
    if (what === 'a pull down') {
      await screen.findByTestId('leaderboard-self-hero');
      slow();
      await act(async () => { void screen.getByTestId('leaderboard-list').props.refreshControl.props.onRefresh(); });
    }
    if (what === 'a share') {
      board.save.mockReturnValueOnce(new Promise((yes) => { saved = yes; }));
      await fireEvent.press(await screen.findByTestId('leaderboard-opt-in-button'));
      slow();
    }
    await fireEvent.press(screen.getByTestId('leaderboard-settings-link'));
    await act(async () => { mockListeners.blur(); mockListeners.transitionEnd(); });
    await act(async () => { saved({ success: true, enabled: true }); });
    await act(async () => { settle(shared(3)); });
    nobody();
    expect(screen.getByTestId('leaderboard-loading')).toBeTruthy(); // a swipe back uncovers the still rows
    board.get.mockResolvedValueOnce(priv());
    await act(async () => { mockListeners.focus(); });
    expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(screen.getByTestId('leaderboard-opt-in-button').props.accessibilityState).toMatchObject({ busy: false });
  });
});

describe('LEADERBOARD-M: how many share, when the server counts them', () => {
  it.each([
    [7, "7 of Sam's clients share a score. Share yours to see the board. You can stop any time."],
    [1, "1 of Sam's clients shares a score. Share yours to see the board. You can stop any time."],
    [0, 'Share yours to see the board. You can stop any time.'],
  ])('sharing_count %s and no row: "%s"', async (sharing_count, sentence) => {
    board.get.mockResolvedValue({ ...priv(0), sharing_count });
    await open();
    expect(await screen.findByText(sentence)).toBeTruthy();
    expect(within(screen.getByTestId('leaderboard-preview-row')).getByText('Jordan B.')).toBeTruthy();
  });

  it('the number of the server goes before the rows of the answer', async () => {
    board.get.mockResolvedValue({ ...priv(7), sharing_count: 6 });
    await open();
    expect(await screen.findByText(/^6 of Sam's clients share a score\./)).toBeTruthy();
  });

  it('the read asks for it with x-client-challenge-view: 2 and hands the number on; an answer without it stays as it is', async () => {
    const real = jest.requireActual('../services/leaderboardApi') as { getLeaderboard: typeof getLeaderboard };
    jest.mocked(api.get).mockResolvedValueOnce({ data: { ...priv(0), sharing_count: 7 } } as never);
    expect(await real.getLeaderboard()).toMatchObject({ entries: [], sharing_count: 7 });
    expect(jest.mocked(api.get).mock.calls).toEqual([['/me/leaderboard', { headers: { 'x-client-challenge-view': '2' } }]]);
    jest.mocked(api.get).mockResolvedValueOnce({ data: priv(2) } as never);
    expect(await real.getLeaderboard()).toEqual(priv(2));
  });
});

describe('LEADERBOARD-M: shared', () => {
  it('place 3 of 7: the one above, the person and the one below, then the full board', async () => {
    board.get.mockResolvedValue(shared(3));
    await open();
    const hero = within(await screen.findByTestId('leaderboard-self-hero'));
    expect(hero.getByText('Your place')).toBeTruthy();
    expect(hero.getByText('3rd')).toBeTruthy();
    expect(hero.getByText('of 7 sharing')).toBeTruthy();
    expect(screen.getByText('Beside you')).toBeTruthy();
    expect(rowNames()).toEqual(['Rank 2, Ben T., score 84 of 100', 'Rank 3, you, Jordan B., score 78 of 100', 'Rank 4, Dee W., score 70 of 100']);
    expect(within(screen.getByTestId('leaderboard-self-row')).getByText('you')).toBeTruthy();
    await fireEvent.press(screen.getByText('Show the full board'));
    expect(rowNames()).toHaveLength(7);
    expect(screen.queryByText('Show the full board')).toBeNull();
    expect(screen.queryByText('Beside you')).toBeNull();
  });

  it.each([[1, [1, 2, 3], '1st'], [7, [5, 6, 7], '7th']] as const)('place %s shows the two nearest', async (me, ranks, place) => {
    board.get.mockResolvedValue(shared(me));
    await open();
    expect(within(await screen.findByTestId('leaderboard-self-hero')).getByText(place)).toBeTruthy();
    expect(rowNames().map((l) => Number(/^Rank (\d+)/.exec(l)![1]))).toEqual(ranks);
    expect(rowNames().filter((l) => /, you, /.test(l))).toHaveLength(1);
  });

  it.each([[2, '2nd'], [11, '11th'], [12, '12th'], [13, '13th'], [21, '21st'], [22, '22nd'], [23, '23rd'], [111, '111th']])('place %s reads %s', async (rank, place) => {
    const answer = shared(3);
    answer.entries[2].rank = rank;
    board.get.mockResolvedValue(answer);
    await open();
    expect(await screen.findByText(place)).toBeTruthy();
  });

  it('three or fewer who share: all of them, and no way to a fuller board', async () => {
    board.get.mockResolvedValue(shared(2, null, 3));
    await open();
    await screen.findByTestId('leaderboard-self-hero');
    expect(rowNames()).toHaveLength(3);
    expect(screen.queryByText('Show the full board')).toBeNull();
  });

  it.each([
    [4, 'Score 78 of 100, up 4 since the last update'],
    [-4, 'Score 78 of 100, down 4 since the last update'],
    [0, 'Score 78 of 100'],
    [null, 'Score 78 of 100'],
  ])('a change of %s reads "%s", never in red', async (delta, sentence) => {
    board.get.mockResolvedValue(shared(3, delta));
    await open();
    const line = await screen.findByText(sentence);
    expect(StyleSheet.flatten(line.props.style).color).toBe(fp.n700);
    expect(styles().filter((s) => s.color === fp.error || s.backgroundColor === fp.error)).toEqual([]);
    expect(words()).not.toMatch(/this week/i);
  });

  it('alone: "Nobody else shares yet.", and the own score stays', async () => {
    board.get.mockResolvedValue(shared(1, null, 1));
    await open();
    const hero = within(await screen.findByTestId('leaderboard-self-hero'));
    expect(hero.getByText('Nobody else shares yet.')).toBeTruthy();
    expect(hero.getByText('Score 91 of 100')).toBeTruthy();
    expect(screen.queryByText(/sharing/)).toBeNull();
    expect(screen.queryByText('Beside you')).toBeNull();
    expect(screen.queryAllByLabelText(/^Rank/)).toEqual([]);
  });

  it('a long name takes a second line: no name on the board is held to one', async () => {
    const answer = shared(3);
    answer.entries[1].displayName = 'Maximiliana Featherstonehaugh Montgomery';
    board.get.mockResolvedValue(answer);
    await open();
    expect((await screen.findByText('Maximiliana Featherstonehaugh Montgomery')).props.numberOfLines).toBeUndefined();
  });

  it('shares, and the answer holds no own row yet: the board, no made-up place, and nobody is called "Beside you"', async () => {
    const answer = shared(3);
    answer.entries = answer.entries.filter((e) => !e.isRequester);
    board.get.mockResolvedValue(answer);
    await open();
    expect(await screen.findByLabelText(/^Rank 1, /)).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
    expect(screen.queryByText('Beside you')).toBeNull();
    expect(screen.queryByText('Nobody else shares yet.')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Show the full board'));
    expect(rowNames()).toHaveLength(6);
  });

  it('is_opted_in alone decides: an own row in the answer of a private person shows no place', async () => {
    const answer = shared(3);
    answer.viewer = { is_opted_in: false, rank: null, score: null };
    board.get.mockResolvedValue(answer);
    await open();
    expect(await screen.findByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-self-hero')).toBeNull();
    expect(screen.queryByTestId('leaderboard-self-row')).toBeNull();
  });
});

describe('LEADERBOARD-M: a blocked person', () => {
  const block = (id: string) => ({ blocked: [{ id, displayName: 'x', blockedAt: '2026-01-01T00:00:00.000Z' }] });

  it('KT-2: leaves the board at once, with the count and the places of those below', async () => {
    board.get.mockResolvedValue(shared(3));
    await open();
    await screen.findByTestId('leaderboard-self-hero');
    await act(async () => { useBlockedUsersStore.setState(block('p1')); });
    expect(screen.getByText('2nd')).toBeTruthy();
    expect(screen.getByText('of 6 sharing')).toBeTruthy();
    expect(rowNames()).toEqual(['Rank 1, Ben T., score 84 of 100', 'Rank 2, you, Jordan B., score 78 of 100', 'Rank 3, Dee W., score 70 of 100']);
    await fireEvent.press(screen.getByText('Show the full board'));
    expect(words()).not.toMatch(/Ana P\./);
  });

  it('KT-2: is not counted for a private person either', async () => {
    useBlockedUsersStore.setState(block('p1'));
    jest.mocked(api.get).mockImplementation(async (url: string) =>
      (url === '/users/blocks' ? { data: [{ blockedId: 'p1', displayName: 'x', blockedAt: '2026-01-01T00:00:00.000Z' }] }
        : url === '/v1/clients/me/coach' ? { data: { name: 'Sam Carter' } } : { data: [], headers: {} }) as never);
    await open();
    expect(await screen.findByText(/^6 of Sam's clients share a score\./)).toBeTruthy();
  });

  it('KT-2: the board waits for the list of blocked people, so nobody shows and then goes', async () => {
    let list: () => void = () => {};
    jest.mocked(api.get).mockImplementation((url: string) =>
      (url === '/users/blocks' ? new Promise((r) => { list = () => r({ data: [{ blockedId: 'p2', displayName: 'x', blockedAt: '2026-01-01T00:00:00.000Z' }] }); })
        : Promise.resolve({ data: url === '/v1/clients/me/coach' ? { name: 'Sam Carter' } : [], headers: {} })) as never);
    board.get.mockResolvedValue(shared(3));
    await open();
    await waitFor(() => expect(api.get).toHaveBeenCalledWith('/users/blocks'));
    expect(screen.getByTestId('leaderboard-loading')).toBeTruthy();
    await act(async () => { list(); });
    expect(await screen.findByTestId('leaderboard-self-hero')).toBeTruthy();
    expect(words()).not.toMatch(/Ben T\./);
  });

  it('holding a row, or its action for a screen reader, asks before it blocks; the own row offers none', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    board.get.mockResolvedValue(shared(2));
    await open();
    const row = await screen.findByTestId('leaderboard-row-p1');
    expect(row.props.accessibilityActions).toEqual([{ name: 'block', label: 'Block Ana P.' }]);
    await fireEvent(row, 'longPress');
    expect(alert.mock.calls[0][0]).toBe('Block Ana P.?');
    expect(api.post).not.toHaveBeenCalled();
    const buttons = alert.mock.calls[0][2]!;
    await act(async () => { await buttons.find((b) => b.text === 'Block')!.onPress!(); });
    expect(jest.mocked(api.post).mock.calls[0].slice(0, 2)).toEqual(['/community/blocks', { user_id: 'p1' }]);
    expect(screen.queryByTestId('leaderboard-row-p1')).toBeNull();
    await fireEvent(screen.getByTestId('leaderboard-row-p3'), 'accessibilityAction', { nativeEvent: { actionName: 'block' } });
    expect(alert.mock.calls[1][0]).toBe('Block Cole R.?');
    const mine = screen.getByTestId('leaderboard-self-row');
    expect(mine.props.accessibilityActions).toBeUndefined();
    await fireEvent(mine, 'longPress');
    expect(alert).toHaveBeenCalledTimes(2);
    alert.mockRestore();
  });

  it('KT-2: the settings page draws no other person of the answer', async () => {
    board.get.mockResolvedValue(shared(3));
    await render(<QueryClientProvider client={queryClient}><LeaderboardSettingsScreen /></QueryClientProvider>);
    await screen.findByTestId('leaderboard-opt-in-switch');
    for (const name of NAMES.filter((n) => n !== 'Cole R.')) expect(words()).not.toContain(name);
  });
});

describe('LeaderboardScreen: source guards', () => {
  it('keeps a self-row identifier without fixed palette colors', () => {
    expect(PAGE_SRC()).toMatch(/leaderboard-self-row/);
    expect(PAGE_SRC()).not.toMatch(/#[0-9a-f]{6}/i);
  });

  it('uses combinedScore field, not any raw health field', () => {
    expect(PAGE_SRC()).toMatch(/combinedScore/);
    expect(PAGE_SRC()).not.toMatch(/rawWeight|raw_weight|bodyFat|body_fat/i);
    expect(PAGE_SRC()).not.toMatch(/income|finance|netWorth/i);
  });

  it('does not use emoji or podium/medal language', () => {
    expect(PAGE_SRC()).not.toMatch(/\u{1F3C6}|\u{1F947}|\u{1F948}|\u{1F949}|\u{1F389}|confetti/iu);
    expect(PAGE_SRC()).not.toMatch(/podium|medal/i);
  });

  it('the page stays under 400 lines, and the cream card with a dark left edge is not on it', () => {
    expect(source('screens', 'client', 'LeaderboardScreen.tsx').split('\n').length).toBeLessThan(400);
    expect(PAGE_SRC()).not.toMatch(/schemeCard/);
  });
});

describe('LeaderboardSettingsScreen — source guards', () => {
  it('renders opt-in switch with testID leaderboard-opt-in-switch', () => {
    expect(SETTINGS_SRC).toMatch(/testID="leaderboard-opt-in-switch"/);
  });

  // LEADERBOARD-SETTINGS-M (#DYN-E103): the same parts in the one line of the picked page.
  it('"I picked mockups for leaderboards/challenges": says what counts in plain English', () => {
    expect(SETTINGS_SRC).toMatch(/Check-ins/);
    expect(SETTINGS_SRC).toMatch(/workouts logged/);
    expect(SETTINGS_SRC).toMatch(/meals logged/);
    expect(SETTINGS_SRC).toMatch(/messages with/);
    expect(SETTINGS_SRC).toMatch(/check-in streak/);
  });

  it('"I picked mockups for leaderboards/challenges": explicitly states what is never shown', () => {
    expect(SETTINGS_SRC).toMatch(/Never shown/);
    // Must mention weight and finance as excluded categories
    expect(SETTINGS_SRC).toMatch(/body weight/i);
    expect(SETTINGS_SRC).toMatch(/money/i);
    expect(SETTINGS_SRC).toMatch(/health data you have not shared/);
  });

  it('caps display name at 40 chars', () => {
    expect(SETTINGS_SRC).toMatch(/maxLength=\{40\}/);
  });
});

describe('leaderboardApi — source guards', () => {
  it('exports getLeaderboard and setLeaderboardOptIn', () => {
    expect(API_SRC).toMatch(/export async function getLeaderboard/);
    expect(API_SRC).toMatch(/export async function setLeaderboardOptIn/);
  });

  it('uses the /me/leaderboard endpoint path', () => {
    expect(API_SRC).toMatch(/\/me\/leaderboard/);
  });

  it('documents that combinedScore is in [0, 100] and never raw data', () => {
    expect(API_SRC).toMatch(/\[0, 100\]/);
    expect(API_SRC).toMatch(/Never raw weight/i);
  });
});
