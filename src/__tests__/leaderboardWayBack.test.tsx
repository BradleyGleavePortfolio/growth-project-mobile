/**
 * The leaderboard and Board settings together: the way there and back, both real pages on the real native stack, over a
 * server with a delay (from the walk of seat LO on #1307, round 2; DECISION on #1317, points 3 and 7).
 *
 * The native stack says when a page is covered and uncovered; a jest run has no such view, so `phone` says it in its place.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import LeaderboardScreen from '../screens/client/LeaderboardScreen';
import LeaderboardSettingsScreen from '../screens/client/LeaderboardSettingsScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn(), delete: jest.fn() } }));
jest.mock('../hooks/useCurrentUser', () => {
  const user = { id: 'self', name: 'Jordan Blake', email: 'jordan@example.org', coach_id: 'coach' };
  return { useCurrentUser: () => user };
});

const OTHERS = ['Ana P.', 'Ben T.', 'Cole R.', 'Dee W.', 'Eli M.', 'Fay K.', 'Gus H.'];
/** `reads` and `writes`: answers that wait, oldest first, while `slow` says so. The server reads its table as the ask comes. */
const server = { on: false, name: null as string | null, slowReads: false, slowWrites: false, reads: [] as Array<() => void>, writes: [] as Array<() => void> };
const board = () => {
  const people = OTHERS.map((displayName, i) => ({ userId: `p${i}`, displayName, combinedScore: 90 - i * 8, isRequester: false }));
  if (server.on) people.push({ userId: 'self', displayName: server.name ?? 'Jordan B.', combinedScore: 71, isRequester: true });
  const entries = people.sort((a, b) => b.combinedScore - a.combinedScore).map((p, i) => ({ ...p, rank: i + 1, weekDelta: 1 }));
  const rank = entries.find((p) => p.isRequester)?.rank ?? null;
  return { entries, selfRank: rank, viewer: { is_opted_in: server.on, rank, score: 71 } };
};

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<ParamListBase>();
const Home = () => null;
const settle = async () => { for (let i = 0; i < 5; i += 1) await act(async () => { await Promise.resolve(); }); };
async function open() {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 28, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={queryClient}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Home' }, { name: 'Leaderboard' }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Home" component={Home} />
            <Stack.Screen name="Leaderboard" component={LeaderboardScreen} />
            <Stack.Screen name="LeaderboardSettings" component={LeaderboardSettingsScreen as React.ComponentType<object>} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await settle();
}

type Node = { props?: Record<string, unknown>; children?: unknown };
/** Every element of the stack, of a covered page too: a swipe uncovers it. */
function all(n: unknown = screen.toJSON(), out: Array<Node | string> = []): Array<Node | string> {
  if (Array.isArray(n)) n.forEach((c) => all(c, out));
  else if (typeof n === 'string') out.push(n);
  else if (n && typeof n === 'object') { out.push(n as Node); all((n as Node).children, out); }
  return out;
}
const boardPage = () => {
  const page = all().find((n) => typeof n === 'object' && n.props?.testID === 'leaderboard-screen');
  return all(page).map((n) => (typeof n === 'string' ? n : String(n.props?.accessibilityLabel ?? ''))).join(' ');
};
const names = () => [...OTHERS, 'Jordan B.', 'JB'].filter((n) => boardPage().includes(n));
/** The board's own card in the native stack is covered or uncovered. */
const phone = async (what: 'onDisappear' | 'onAppear') => {
  const cards = all().filter((n): n is Node => typeof n === 'object' && typeof n.props?.onDisappear === 'function' && typeof n.props?.onAppear === 'function');
  expect(cards).toHaveLength(3);
  await act(async () => { (cards[1].props![what] as (e: object) => void)({ nativeEvent: {} }); });
  await settle();
};
const toSettings = async () => { await fireEvent.press(screen.getByTestId('leaderboard-settings-link')); await settle(); await phone('onDisappear'); };
const back = async () => { await act(async () => { nav.goBack(); }); await settle(); };
const flip = async (on: boolean) => { await act(async () => { fireEvent(screen.getByTestId('leaderboard-opt-in-switch'), 'valueChange', on); }); await settle(); };
const next = async (list: Array<() => void>) => { await act(async () => { list.shift()!(); }); await settle(); };
const here = () => nav.getCurrentRoute()?.name;

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  useBlockedUsersStore.setState({ blocked: [], hydrated: true, userId: 'self' });
  Object.assign(server, { on: false, name: null, slowReads: false, slowWrites: false, reads: [], writes: [] });
  jest.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Carter' } } as never;
    if (url !== '/me/leaderboard') return { data: [], headers: {} } as never;
    const data = board();
    if (server.slowReads) await new Promise<void>((go) => { server.reads.push(go); });
    return { data } as never;
  });
  jest.mocked(api.post).mockImplementation(async (_url, body) => {
    const { enabled, displayName } = body as { enabled: boolean; displayName?: string };
    if (server.slowWrites) await new Promise<void>((go) => { server.writes.push(go); });
    Object.assign(server, { on: enabled, name: enabled ? displayName ?? null : null });
    return { data: { success: true, enabled } } as never;
  });
});
afterEach(() => { queryClient.clear(); });

it.each(['by the arrow', 'by a swipe'])('nothing changed there, back %s: no old name on the way, then the place', async (how) => {
  server.on = true;
  await open();
  expect(boardPage()).toContain('of 8 sharing');
  await toSettings();
  expect(names()).toEqual([]);
  server.slowReads = true;
  if (how === 'by a swipe') await phone('onAppear');
  await back();
  expect(names()).toEqual([]);
  await next(server.reads);
  expect(boardPage()).toContain('of 8 sharing');
  expect(names()).toHaveLength(3);
});

it.each(['by the arrow', 'by a swipe'])('stopped there, back %s: the private card, and never the old board', async (how) => {
  server.on = true;
  await open();
  await toSettings();
  await flip(false);
  server.slowReads = true;
  if (how === 'by a swipe') await phone('onAppear');
  await back();
  expect(names()).toEqual([]);
  expect(boardPage()).not.toMatch(/sharing/);
  await next(server.reads);
  expect(boardPage()).toContain("7 of Sam's clients share a score.");
  expect(names()).toEqual(['Jordan B.']); // the own name, as others would see it
});

it('stopped and Back in one breath: the board is read after the stop, not before it', async () => {
  server.on = true;
  await open();
  await toSettings();
  server.slowWrites = true;
  await flip(false);
  await back();
  expect(here()).toBe('LeaderboardSettings');
  await next(server.writes);
  expect(here()).toBe('Leaderboard');
  expect(boardPage()).toContain('See where you stand');
  expect(boardPage()).not.toMatch(/of 8 sharing/);
});

it('shared there with a chosen name: no old card on the way back, and the name stays the chosen one', async () => {
  await open();
  await toSettings();
  await fireEvent.changeText(screen.getByTestId('leaderboard-settings-name-input'), 'JB');
  await flip(true);
  server.slowReads = true;
  await back();
  expect(screen.queryByTestId('leaderboard-opt-in-button')).toBeNull();
  await next(server.reads);
  expect(names()).toContain('JB');
  expect(server).toMatchObject({ on: true, name: 'JB' });
});

it('the board had no answer yet when settings opened: nothing lands under that page', async () => {
  server.on = true;
  server.slowReads = true;
  await open();
  await toSettings();
  server.slowReads = false;
  await next(server.reads);
  await next(server.reads); // the board's own read, then the one of the settings page
  expect(names()).toEqual([]);
  await flip(false);
  await phone('onAppear');
  expect(names()).toEqual([]);
  await back();
  expect(boardPage()).toContain("7 of Sam's clients share a score.");
});
