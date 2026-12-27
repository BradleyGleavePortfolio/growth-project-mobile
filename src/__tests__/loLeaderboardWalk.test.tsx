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
  board.get.mockResolvedValue(priv());
  board.save.mockResolvedValue({ success: true, enabled: true });
});
afterEach(() => { queryClient.clear(); });

/* LO-LEADERBOARD-M-1: the outcome seat's walks. The "server" is leaderboard.service.ts line for line (ranks, ties, names). */
type Person = { id: string; name: string; chosen: string | null; on: boolean; score: number; prev?: number };
const nameOf = (m: Person) => {
  const chosen = m.chosen?.trim(); if (chosen) return chosen;
  const parts = (m.name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'Member';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return last ? `${parts[0]} ${last}.` : parts[0];
};
function server(folk: Person[], me: string): LeaderboardResponse {
  const mine = folk.find((p) => p.id === me)!;
  const scored = folk.filter((p) => p.on).sort((a, b) => b.score - a.score);
  const entries: LeaderboardEntry[] = []; let rank = 0, prevScore = -1, tie = 0;
  for (const p of scored) {
    if (p.score !== prevScore) { rank += 1 + tie; tie = 0; } else tie += 1;
    prevScore = p.score;
    entries.push({ rank, userId: p.id, displayName: nameOf(p), combinedScore: p.score, weekDelta: p.prev === undefined ? null : p.score - p.prev, isRequester: p.id === me });
  }
  const own = entries.find((e) => e.isRequester);
  return { entries, selfRank: own?.rank ?? null, viewer: { is_opted_in: mine.on, rank: mine.on ? own?.rank ?? null : null, score: mine.score } };
}
let folk: Person[];
const rnd = (() => { let s = 7; return () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; }; })();
const roster = (n: number, spread = 101): Person[] => [
  { id: 'self', name: 'Jordan Blake', chosen: null, on: false, score: Math.floor(rnd() * spread) },
  ...Array.from({ length: n - 1 }, (_, i) => ({ id: `c${i}`, name: `Client${i} Zed`, chosen: null, on: true, score: Math.floor(rnd() * spread) })),
];
const live = () => {
  board.get.mockImplementation(async () => server(folk, 'self'));
  board.save.mockImplementation(async (p) => { const m = folk.find((x) => x.id === 'self')!; m.on = p.enabled; m.chosen = p.enabled ? p.displayName?.trim() ?? null : null; return { success: true, enabled: p.enabled }; });
};
const blockOf = (ids: string[]) => ids.map((id) => ({ id, displayName: 'x', blockedAt: '2026-01-01T00:00:00.000Z' }));

describe('LO walk: a shy client looks, shares, stops', () => {
  it('45 clients: private, share, place, stop: nobody named before and after', async () => {
    folk = roster(45); live(); await open();
    expect(await screen.findByText(/^44 of Sam's clients share a score\./)).toBeTruthy();
    expect(words()).not.toMatch(/Client\d/);
    await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
    await screen.findByTestId('leaderboard-self-hero');
    expect(screen.getByText('of 45 sharing')).toBeTruthy();
    folk[0].on = false; // stopped on the settings page
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    expect(await screen.findByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(words()).not.toMatch(/Client\d/);
  });

  it('STOPPED, back on the board, the read is slow: does the page still name the others and say a place?', async () => {
    folk = roster(12); folk[0].on = true; live(); await open();
    await screen.findByTestId('leaderboard-self-hero');
    await act(async () => { mockListeners.blur(); });
    folk[0].on = false; let go: () => void = () => {};
    board.get.mockImplementation(() => new Promise((r) => { go = () => r(server(folk, 'self')); }));
    await act(async () => { mockListeners.focus(); });
    console.log('WHILE THE READ RUNS:', words());
    await act(async () => { go(); });
    console.log('AFTER:', words());
    expect(words()).not.toMatch(/Client\d/);
  });

  it('the save is taken by the server but its answer is lost', async () => {
    folk = roster(5); live(); await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    board.save.mockImplementationOnce(async () => { folk[0].on = true; throw new Error('timeout of 30000ms exceeded'); });
    const reads = board.get.mock.calls.length;
    await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
    await act(async () => { await Promise.resolve(); });
    console.log('LOST ANSWER, reads after', board.get.mock.calls.length - reads, words());
  });

  it('the save works, the read after it fails', async () => {
    folk = roster(5); live(); await open();
    await screen.findByTestId('leaderboard-opt-in-card');
    board.get.mockRejectedValueOnce(new Error('offline'));
    await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
    await screen.findByTestId('leaderboard-error');
    console.log('SAVED, READ FAILED:', words());
    await fireEvent.press(screen.getByLabelText('Retry loading leaderboard'));
    expect(await screen.findByTestId('leaderboard-self-hero')).toBeTruthy();
  });

  it('two taps in one moment', async () => {
    folk = roster(5); live(); await open();
    const b = await screen.findByTestId('leaderboard-opt-in-button');
    await act(async () => { void fireEvent.press(b); void fireEvent.press(b); });
    await screen.findByTestId('leaderboard-self-hero');
    console.log('TWO TAPS, saves:', board.save.mock.calls.length);
  });

  it('the board is switched off at the server: Share my place answers yes and nothing changes', async () => {
    const off: LeaderboardResponse = { entries: [], selfRank: null, viewer: { is_opted_in: false, rank: null, score: null } };
    board.get.mockResolvedValue(off); await open();
    await fireEvent.press(await screen.findByTestId('leaderboard-opt-in-button'));
    await waitFor(() => expect(board.get).toHaveBeenCalledTimes(2));
    console.log('SWITCHED OFF:', words());
  });

  it('full board, stop, share again: does it open on the full board?', async () => {
    folk = roster(8); folk[0].on = true; live(); await open();
    await screen.findByTestId('leaderboard-self-hero');
    await fireEvent.press(screen.getByTestId('leaderboard-full-link'));
    folk[0].on = false;
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    await screen.findByTestId('leaderboard-opt-in-card');
    await fireEvent.press(screen.getByTestId('leaderboard-opt-in-button'));
    await screen.findByTestId('leaderboard-self-hero');
    console.log('AFTER SHARING AGAIN rows:', screen.queryAllByLabelText(/^Rank/).length, 'beside:', !!screen.queryByText('Beside you'));
  });

  it('back from settings with no signal', async () => {
    folk = roster(8); folk[0].on = true; live(); await open();
    await screen.findByTestId('leaderboard-self-hero');
    board.get.mockRejectedValue(new Error('offline'));
    await act(async () => { mockListeners.blur(); mockListeners.focus(); });
    expect(await screen.findByTestId('leaderboard-error')).toBeTruthy();
    expect(words()).not.toMatch(/Client\d/);
  });

  it('a blocked person: the place now is the place the server says once it leaves them out (120 boards, ties)', async () => {
    const wrong: string[] = [];
    for (let k = 0; k < 120; k += 1) {
      folk = roster(3 + Math.floor(rnd() * 43), k % 2 ? 6 : 101); folk[0].on = true; live();
      const gone = folk.slice(1).filter(() => rnd() < 0.2).map((p) => p.id);
      useBlockedUsersStore.setState({ blocked: blockOf(gone) as never });
      jest.mocked(api.get).mockImplementation(async (url: string) => (url === '/users/blocks' ? { data: gone.map((id) => ({ blockedId: id, displayName: 'x', blockedAt: '2026-01-01T00:00:00.000Z' })) }
        : url === '/v1/clients/me/coach' ? coach() : { data: [], headers: {} }) as never);
      await open(); await screen.findByTestId('leaderboard-self-hero');
      const later = server(folk.filter((p) => !gone.includes(p.id)), 'self');
      const all = later.entries; const at = all.findIndex((e) => e.isRequester);
      const from = Math.min(Math.max(at - 1, 0), Math.max(all.length - 3, 0));
      const want = all.length === 1 ? [] : all.slice(from, from + 3).map((e) => `Rank ${e.rank}, ${e.isRequester ? 'you, ' : ''}${e.displayName}, score ${e.combinedScore} of 100`);
      const got = screen.queryAllByLabelText(/^Rank/).map((r) => r.props.accessibilityLabel);
      if (JSON.stringify(got) !== JSON.stringify(want)) wrong.push(`${k}: ${got} / ${want}`);
      if (all.length > 1 && !screen.queryByText(`of ${all.length} sharing`)) wrong.push(`${k}: count`);
      await screen.unmount();
    }
    expect(wrong).toEqual([]);
  }, 120000);

  it('"Others would see" is the name the board then shows', async () => {
    const seen: string[] = [];
    for (const name of ['Jordan Blake', 'Jordan', ' Ana  Maria  de la Cruz ', 'jo van-Dyke', 'Zoë Ångström', '李 小龙', 'Bo "Tank" Reed', 'Anna B.', 'Dr. Sam O\'Neil', 'jordan@example.org', 'Jordan jordan@example.org', '😀 Lee', 'Lee 😀']) {
      mockUser.current = { id: 'self', name, email: 'jordan@example.org', coach_id: 'coach' };
      folk = roster(4); folk[0].name = name; live(); await open();
      await screen.findByTestId('leaderboard-opt-in-card');
      const before = screen.getByTestId('leaderboard-preview-row').props.accessibilityLabel.replace(/, score out of 100$/, '');
      // getLeaderboard is a stand-in here; the real one reads the name through memberName.
      const { memberName } = jest.requireActual('../api/memberName');
      const after = memberName(nameOf(folk[0]));
      if (before !== after) seen.push(`${name}: before "${before}", on the board "${after}"`);
      await screen.unmount();
    }
    console.log('NAMES THAT DIFFER:', seen);
  });

  it('a refused block: the person stays on the board, with a reason', async () => {
    const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
    folk = roster(3); folk[0].on = true; live(); await open();
    await screen.findByTestId('leaderboard-self-hero');
    jest.mocked(api.post).mockRejectedValue(Object.assign(new Error('500'), { isAxiosError: true, response: { status: 500, data: {} } }));
    await fireEvent(screen.getByTestId('leaderboard-row-c0'), 'longPress');
    await act(async () => { await alert.mock.calls[0][2]!.find((b) => b.text === 'Block')!.onPress!(); });
    console.log('REFUSED BLOCK:', alert.mock.calls.map((c) => c.slice(0, 2)));
    expect(screen.getByTestId('leaderboard-row-c0')).toBeTruthy();
    alert.mockRestore();
  });

  it.each([[1, 'st'], [2, 'nd'], [3, 'rd'], [4, 'th'], [10, 'th'], [11, 'th'], [12, 'th'], [13, 'th'], [21, 'st'], [22, 'nd'], [33, 'rd'], [100, 'th'], [101, 'st'], [111, 'th'], [112, 'th'], [113, 'th'], [121, 'st'], [212, 'th'], [1011, 'th']])('%s%s', (n, end) => {
    const { placeWords } = jest.requireActual('../components/community/leaderboard/BoardParts');
    expect(placeWords(n)).toBe(`${n}${end}`);
  });

  it('two sharing, both at the same score', async () => {
    folk = roster(2); folk[0].on = true; folk[0].score = 50; folk[1].score = 50; live(); await open();
    await screen.findByTestId('leaderboard-self-hero');
    console.log('TIE OF TWO:', words());
  });

  it('everybody at 0', async () => {
    folk = roster(6).map((p) => ({ ...p, score: 0, on: true })); live(); await open();
    await screen.findByTestId('leaderboard-self-hero');
    console.log('ALL ZERO:', words());
  });
});
