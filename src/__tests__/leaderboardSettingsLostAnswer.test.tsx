/**
 * Review test of LO-LEADERBOARD-SETTINGS-M-1 (growth-project-mobile#1317, round 1). Red at 5834584f34.
 * B1: the server takes a save and its answer is lost on the way (a timeout). Others see the person, and the page says
 * "Nothing. You are private." The page does not know, so it has to ask the board again, as the leaderboard of #1307 does.
 * C1: the switch is turned off while a name is still being saved, and it jumps back to on.
 * The set-up is the one of LeaderboardSettingsScreen.test.tsx, with a server that can lose an answer.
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



const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 50)); });

describe('B1: a lost answer to a save the server took', () => {
  it('the switch on: the page never says "You are private" while others see the row', async () => {
    await open();
    server.lost = true;
    await flip(true);
    await settle();
    expect(server.on).toBe(true); // the board of every other client has "Jordan B., 78"
    expect(screen.queryByText('Nothing. You are private.')).toBeNull();
  });

  it('a name: the row says the name others see', async () => {
    Object.assign(server, { on: true, name: 'Morning Lifter' });
    await open();
    server.lost = true;
    await type('Quiet One');
    await leaveField();
    await settle();
    expect(server.name).toBe('Quiet One');
    expect(others()).toHaveTextContent('Quiet One78');
  });
});

describe('C1: off while a name is on its way', () => {
  it('the switch stays off from the touch to the answer', async () => {
    server.on = true;
    await open();
    const answers: Array<() => void> = [];
    jest.mocked(api.post).mockImplementation((_url, body) => new Promise((resolve) => {
      const { enabled, displayName } = body as { enabled: boolean; displayName?: string };
      answers.push(() => { Object.assign(server, { on: enabled, name: enabled ? displayName ?? null : null }); resolve({ data: {} } as never); });
    }));
    await type('Morning Lifter');
    await leaveField();
    await flip(false);
    expect(toggle().props.value).toBe(false);
    await act(async () => { answers[0](); });
    await settle();
    expect(answers).toHaveLength(2); // the "off" is on its way
    expect(toggle().props.value).toBe(false);
  });
});
