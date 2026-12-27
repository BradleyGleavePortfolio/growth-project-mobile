/** Attack seat, growth-project-mobile#1317 round 1: lost answers, the switch and the name together, the way out. */
import React from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, TextInput } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClientProvider } from '@tanstack/react-query';
import { NavigationContainer, createNavigationContainerRef, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import api from '../services/api';
import { queryClient } from '../services/queryClient';
import { useBlockedUsersStore } from '../store/blockedUsersStore';
import * as settings from '../screens/client/LeaderboardSettingsScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
const mockUser: { current: Record<string, unknown> } = { current: {} };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser.current }));

const REASON = 'This display name was not saved because it appears to contain abusive or explicit language. Choose another name.';
const http = (status: number, data: unknown = {}) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data } });
const refusal = () => http(422, { error: 'content_rejected', code: 'community.content.rejected', message: REASON });

/** The server: it keeps a name only for a person who shares, and sends the own score to a private person too. */
const server = { on: false, name: null as string | null, usual: 'Jordan B.', fails: null as null | (() => Error), hold: null as null | Promise<void>, closed: false, down: false, quiet: false, lost: false, lostOff: false };
const board = () => ({
  entries: [
    { rank: 1, userId: 'p1', displayName: 'Kim L.', combinedScore: 91, weekDelta: null, isRequester: false },
    ...(server.on ? [{ rank: 2, userId: 'self', displayName: server.name ?? server.usual, combinedScore: 78, weekDelta: null, isRequester: true }] : []),
  ],
  selfRank: server.on ? 2 : null, viewer: { is_opted_in: server.on, rank: server.on ? 2 : null, score: server.quiet && !server.on ? null : 78 },
});
const sent = () => jest.mocked(api.post).mock.calls.map(([, body]) => body as { enabled: boolean; displayName?: string });

const Stack = createNativeStackNavigator();
const nav = createNavigationContainerRef<ParamListBase>();
const Empty = () => null;
async function open(params?: object, wait = 'leaderboard-opt-in-switch') {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 28, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={queryClient}>
        <NavigationContainer ref={nav} initialState={{ index: 1, routes: [{ name: 'Leaderboard' }, { name: 'LeaderboardSettings', params }] }}>
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Leaderboard" component={Empty} />
            <Stack.Screen name="LeaderboardSettings" component={settings.default as React.ComponentType<object>} />
            <Stack.Screen name="Other" component={Empty} />
          </Stack.Navigator>
        </NavigationContainer>
      </QueryClientProvider>
    </SafeAreaProvider>,
  );
  await screen.findByTestId(wait);
}
const field = () => screen.getByTestId('leaderboard-settings-name-input');
const toggle = () => screen.getByTestId('leaderboard-opt-in-switch');
const others = () => screen.getByTestId('leaderboard-settings-panel');
const flip = async (on: boolean) => { await act(async () => { fireEvent(toggle(), 'valueChange', on); }); };
const type = (words: string) => fireEvent.changeText(field(), words);
const leaveField = async () => { await act(async () => { fireEvent(field(), 'blur'); }); };
const back = async () => { await act(async () => { nav.goBack(); }); };
const here = () => nav.getCurrentRoute()?.name;
/** Holds every save until the returned function is called. */
function slowServer(): () => Promise<void> {
  let go = () => {};
  server.hold = new Promise<void>((resolve) => { go = resolve; });
  return async () => { server.hold = null; await act(async () => { go(); }); };
}

beforeEach(() => {
  jest.clearAllMocks();
  queryClient.clear();
  useBlockedUsersStore.setState({ blocked: [], hydrated: true, userId: 'self' });
  Object.assign(server, { on: false, name: null, usual: 'Jordan B.', fails: null, hold: null, closed: false, down: false, quiet: false, lost: false, lostOff: false });
  mockUser.current = { id: 'self', name: 'Jordan Blake', email: 'jordan@example.org', coach_id: 'coach' };
  jest.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/me/leaderboard') {
      if (server.down) throw http(500);
      return { data: board() } as never;
    }
    if (url === '/v1/clients/me/coach') return { data: { name: 'Sam Carter' } } as never;
    return { data: [], headers: server.closed ? { 'x-conversation-closed': '1' } : {} } as never;
  });
  jest.mocked(api.post).mockImplementation(async (_url, body) => {
    const { enabled, displayName } = body as { enabled: boolean; displayName?: string };
    const { fails } = server;
    if (server.hold) await server.hold;
    if (fails && (enabled || fails !== refusal)) throw fails();
    Object.assign(server, { on: enabled, name: enabled ? displayName ?? null : null });
    if (server.lost || (server.lostOff && !enabled)) throw Object.assign(new Error('timeout of 30000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' });
    return { data: { success: true, enabled } } as never;
  });
});
afterEach(() => { queryClient.clear(); });


const settle = async () => { await act(async () => { await new Promise((r) => setTimeout(r, 30)); }); };

describe('B1, the answer to a save is lost', () => {
  it('B1: the server has the person on the board and only its yes was lost: the page never says "You are private"', async () => {
    await open();
    server.lost = true; // the save is taken, the answer never comes (30 seconds, no signal)
    await flip(true);
    await settle();
    expect(server.on).toBe(true);
    expect(screen.queryByText('Nothing. You are private.')).toBeNull();
  });
  it('B1b: the same, and the phone has no signal for a second look either', async () => {
    await open();
    server.lost = true; server.down = true;
    await flip(true);
    await settle();
    expect(server.on).toBe(true);
    expect(screen.queryByText('Nothing. You are private.')).toBeNull();
  });
  it('a lost name: what the row says against what the board has', async () => {
    server.on = true;
    await open();
    server.lost = true;
    await type('Morning Lifter');
    await leaveField();
    await settle();
    expect(others()).toHaveTextContent('Morning Lifter78'); // the board has it
  });
});

describe('C1, a name that waits behind a stop', () => {
  it('stop was taken and its answer lost: a name that waits does not turn sharing on again', async () => {
    server.on = true;
    await open();
    server.lostOff = true;
    await type('Morning Lifter');
    const answer = slowServer();
    await flip(false);
    await leaveField(); // Android's Back puts the keyboard away: the field is left
    await answer();
    await settle();
    expect(server.on).toBe(false);
  });
  it('stop was refused: the reason stays when a name waits behind it', async () => {
    server.on = true;
    await open();
    await type('Morning Lifter');
    const answer = slowServer();
    server.fails = () => http(500);
    await flip(false);
    await leaveField();
    server.fails = null; // only the stop is refused
    await answer();
    await settle();
    expect(screen.queryByText('Could not save your preference. Try again.')).toBeTruthy();
  });
  it('stop, then Back at once with a changed name in the field; the stop is refused: what the person reads and what the server has', async () => {
    server.on = true;
    await open();
    await type('Morning Lifter');
    const answer = slowServer();
    server.fails = () => http(500);
    await flip(false);
    await back();
    server.fails = null; // only the stop is refused
    const at = here();
    await answer();
    await settle();
    expect(server.on && here() === 'Leaderboard').toBe(false);
  });
});

describe('C2, Back right after the switch', () => {
  it('Back right after the switch: does the page wait for the answer, as it does for a name', async () => {
    server.on = true;
    await open();
    const answer = slowServer();
    server.fails = () => http(500);
    await flip(false);
    await back();
    const at = here();
    await answer();
    expect(at).toBe('LeaderboardSettings');
  });
});

describe('C3, the page does not read again', () => {
  it('a stop on another phone, then back to this page from another one: it reads again', async () => {
    server.on = true;
    await open();
    await act(async () => { nav.navigate('Other'); });
    server.on = false;
    await back();
    await settle();
    expect(here()).toBe('LeaderboardSettings');
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
  });
  it('the second look says "not shared": the page follows it', async () => {
    await open();
    jest.mocked(api.post).mockImplementationOnce(async () => ({ data: { success: true, enabled: true } }) as never); // no board: the yes changes nothing
    await flip(true);
    await settle();
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
  });
});

describe('guards that no test holds today (green)', () => {
  it('an old second look never overwrites a newer name', async () => {
    server.on = true;
    await open();
    const late: Array<() => void> = [];
    const real = jest.mocked(api.get).getMockImplementation()!;
    jest.mocked(api.get).mockImplementation(async (url: string, ...rest) => {
      const answer = await real(url, ...rest);
      if (url === '/me/leaderboard') await new Promise<void>((r) => { late.push(r); });
      return answer;
    });
    await type('First'); await leaveField(); await settle();
    await type('Second'); await leaveField(); await settle();
    await act(async () => { late.pop()?.(); });
    await settle();
    await act(async () => { late.forEach((r) => r()); }); // the older look answers last
    await settle();
    expect(others()).toHaveTextContent('Second78');
  });
  it('a refused name sent by the switch: its reason stands under the name', async () => {
    server.fails = refusal;
    await open();
    await type('Bad words');
    await flip(true);
    await settle();
    expect(screen.getByText(REASON)).toBeTruthy();
    expect(screen.queryByText(/^Up to 40/)).toBeNull();
    expect(others()).toHaveTextContent(/^Nothing/);
    expect(toggle().props.value).toBe(false);
  });
});
