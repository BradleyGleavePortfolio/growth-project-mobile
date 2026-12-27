/**
 * LEADERBOARD-SETTINGS-M: "I choose the name, and I can see exactly what others see."
 * Board settings as the owner picked it ("I picked mockups for leaderboards/challenges", #DYN-E103; Style B, its words in
 * the picked list): what others see now, with the switch; the name; what counts; what is never shown.
 *
 * Real: the page, React Navigation with its stack, the leaderboard's own reads and saves. Stand-ins: HTTP (a small server
 * that answers as backend leaderboard.service.ts does) and the person.
 */
import * as fs from 'fs';
import * as path from 'path';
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
import { LogBox } from 'react-native';
void LogBox;
import * as settings from '../screens/client/LeaderboardSettingsScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../services/api', () => ({ __esModule: true, default: { get: jest.fn(), post: jest.fn() } }));
const mockUser: { current: Record<string, unknown> } = { current: {} };
jest.mock('../hooks/useCurrentUser', () => ({ useCurrentUser: () => mockUser.current }));

const ROOT = path.resolve(__dirname, '..', '..');
const REASON = 'This display name was not saved because it appears to contain abusive or explicit language. Choose another name.';
const http = (status: number, data: unknown = {}) => Object.assign(new Error(String(status)), { isAxiosError: true, response: { status, data } });
const refusal = () => http(422, { error: 'content_rejected', code: 'community.content.rejected', message: REASON });

/** The server: it keeps a name only for a person who shares, and sends the own score to a private person too. */
const server = { on: false, name: null as string | null, usual: 'Jordan B.', fails: null as null | (() => Error), hold: null as null | Promise<void>, closed: false, down: false, quiet: false, lost: false };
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
import Board from '../screens/client/LeaderboardScreen';
async function open(params?: object, wait = 'leaderboard-opt-in-switch') {
  await render(
    <SafeAreaProvider initialMetrics={{ frame: { x: 0, y: 0, width: 360, height: 780 }, insets: { top: 28, bottom: 24, left: 0, right: 0 } }}>
      <QueryClientProvider client={queryClient}>
        <NavigationContainer ref={nav} >
          <Stack.Navigator screenOptions={{ headerShown: false }}>
            <Stack.Screen name="Leaderboard" component={Board as React.ComponentType<object>} />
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
  Object.assign(server, { on: false, name: null, usual: 'Jordan B.', fails: null, hold: null, closed: false, down: false, quiet: false, lost: false });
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
    if (server.lost) throw Object.assign(new Error('timeout of 30000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' });
    return { data: { success: true, enabled } } as never;
  });
});
afterEach(() => { queryClient.clear(); });



const ready = () => act(async () => { await new Promise((r) => setTimeout(r, 80)); });
describe('LO walk on the merged tree: the board, Board settings and back', () => {
  beforeEach(() => { useBlockedUsersStore.setState({ blocked: [], hydrated: true, userId: 'self', serverHydrated: true } as never); });
  const sliders = async () => { await act(async () => { fireEvent.press(screen.getByTestId('leaderboard-settings-link')); }); await screen.findByTestId('leaderboard-opt-in-switch'); };
  it('private board, sliders, a name and the switch, Back: the board has the own place; off again, Back: the private card', async () => {
    await open(undefined, 'leaderboard-opt-in-card');
    await sliders();
    await type('Quiet One');
    await leaveField();
    await flip(true);
    await waitFor(() => expect(others()).toHaveTextContent('Quiet One78'));
    await back(); await ready();
    expect(here()).toBe('Leaderboard');
    expect(screen.queryByTestId('leaderboard-opt-in-card')).toBeNull();
    expect(screen.getAllByText('Quiet One').length).toBeGreaterThan(0);
    await sliders();
    expect(field().props.value).toBe('Quiet One');
    await flip(false);
    await waitFor(() => expect(screen.getByText('Nothing. You are private.')).toBeTruthy());
    await back(); await ready();
    expect(screen.getByTestId('leaderboard-opt-in-card')).toBeTruthy();
    expect(screen.queryByText('Quiet One')).toBeNull();
    expect(screen.queryByText('Kim L.')).toBeNull();
  });
  it('"How the score works" opens it at what counts', async () => {
    await open(undefined, 'leaderboard-opt-in-card');
    await act(async () => { fireEvent.press(screen.getByText('How the score works')); });
    await screen.findByTestId('leaderboard-opt-in-switch');
    expect(nav.getCurrentRoute()?.params).toEqual({ at: 'what-counts' });
  });
  it('a name typed and Back: the board under it has the new name', async () => {
    server.on = true;
    await open(undefined, 'leaderboard-list'); await ready();
    await sliders();
    await type('Morning Lifter');
    const go = slowServer();
    await back();
    expect(here()).toBe('LeaderboardSettings');
    await go(); await ready();
    expect(here()).toBe('Leaderboard');
    expect(screen.getAllByText('Morning Lifter').length).toBeGreaterThan(0);
    expect(screen.queryByText('Jordan B.')).toBeNull();
  });
  it('the second Back while the name is on its way: what the board says after it', async () => {
    server.on = true;
    await open(undefined, 'leaderboard-list'); await ready();
    await sliders();
    await type('Morning Lifter');
    const go = slowServer();
    await back(); await back(); await ready();
    expect(here()).toBe('Leaderboard');
    await go(); await ready();
    console.log('second Back: server', server.name, '| board', screen.queryAllByText('Morning Lifter').length ? 'new name' : 'old name until the next read');
  });
  it('the same lost answer on both pages', async () => {
    await open(undefined, 'leaderboard-opt-in-card');
    server.lost = true;
    await act(async () => { fireEvent.press(screen.getByText('Share my place')); }); await ready();
    console.log('board after a lost answer:', screen.queryByTestId('leaderboard-opt-in-card') ? 'private card' : 'the shared board', '| server', server.on);
    server.on = false; server.name = null;
    await sliders();
    await flip(true); await ready();
    console.log('settings after a lost answer:', others().props.accessibilityLabel ?? screen.queryByText('Nothing. You are private.')?.props.children, '| server', server.on);
  });
});
