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
const server = { on: false, name: null as string | null, usual: 'Jordan B.', fails: null as null | (() => Error), hold: null as null | Promise<void>, closed: false, down: false, quiet: false, lost: false, slowRead: null as null | Promise<void> };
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
  Object.assign(server, { on: false, name: null, usual: 'Jordan B.', fails: null, hold: null, closed: false, down: false, quiet: false, lost: false, slowRead: null });
  mockUser.current = { id: 'self', name: 'Jordan Blake', email: 'jordan@example.org', coach_id: 'coach' };
  jest.mocked(api.get).mockImplementation(async (url: string) => {
    if (url === '/me/leaderboard') {
      if (server.slowRead) await server.slowRead;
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

describe('what others see now', () => {
  it('private: nothing, said in words, and the own score the server sends stays off the page', async () => {
    await open();
    expect(screen.getByText('Board settings')).toBeTruthy();
    expect(screen.getByText('Leaderboard')).toBeTruthy();
    expect(others()).toHaveTextContent('Nothing. You are private.Your name and score stay off the board until you share.');
    expect(toggle().props.value).toBe(false);
    expect(screen.queryByText(/78/)).toBeNull();
    expect(screen.queryByText('Jordan B.')).toBeNull();
    expect(screen.queryByText('Kim L.')).toBeNull();
  });

  it('after the switch: the own name and score, as the board has them, and "You can stop any time."', async () => {
    await open();
    await flip(true);
    await waitFor(() => expect(others().props.accessibilityLabel).toBe('Jordan B., score 78 of 100'));
    expect(others()).toHaveTextContent('Jordan B.78');
    expect(screen.getByText('You can stop any time.')).toBeTruthy();
    expect(screen.queryByText('Nothing. You are private.')).toBeNull();
    expect(sent()).toEqual([{ enabled: true, displayName: undefined }]);
    expect(screen.queryByTestId('leaderboard-settings-saved')).toBeNull(); // the tick is for a name, and none was saved
  });

  it('the switch moves at once; the row says it only when the server has said yes', async () => {
    const answer = slowServer();
    await open();
    await flip(true);
    expect(toggle().props.value).toBe(true);
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
    await answer();
    await waitFor(() => expect(others()).toHaveTextContent('Jordan B.78'));
  });

  it.each([[false, 'Jordan B., score 78 of 100'], [true, 'Jordan B.']])(
    'a server that sends no score to a private person: the board is read again after the switch (that read fails: %s)', async (fails, row) => {
      server.quiet = true;
      await open();
      server.down = fails;
      await flip(true);
      await waitFor(() => expect(others().props.accessibilityLabel).toBe(row));
      expect(toggle().props.value).toBe(true);
      expect(screen.getByText('You can stop any time.')).toBeTruthy();
    });

  it('turning it off asks nothing', async () => {
    server.on = true;
    await open();
    expect(others()).toHaveTextContent('Jordan B.78');
    await flip(false);
    await waitFor(() => expect(others()).toHaveTextContent(/^Nothing\. You are private\./));
    expect(sent()).toEqual([{ enabled: false, displayName: undefined }]);
    expect(here()).toBe('LeaderboardSettings');
  });

  it.each([[false, /^Nothing\. You are private\./], [true, /^Jordan B\.78$/]])('a refused switch goes back, with the reason (shared: %s)', async (was, row) => {
    server.on = was;
    server.fails = () => http(500);
    await open();
    await flip(!was);
    expect(await screen.findByText('Could not save your preference. Try again.')).toBeTruthy();
    expect(screen.getByTestId('leaderboard-settings-problem').props.accessibilityLiveRegion).toBe('polite');
    expect(toggle().props.value).toBe(was);
    expect(others()).toHaveTextContent(row);
  });

  it('a touch anywhere on the row is the switch, and the switch says its own words', async () => {
    await open();
    expect(toggle().props.accessibilityLabel).toBe('Share my place');
    await fireEvent.press(screen.getByText('Share my place'));
    await waitFor(() => expect(others()).toHaveTextContent('Jordan B.78'));
  });
});

describe('the name on the board', () => {
  it('a blank name: first name and last initial, and no name is sent', async () => {
    Object.assign(server, { on: true, name: 'Morning Lifter' });
    await open();
    expect(field().props.value).toBe('Morning Lifter');
    await type('  ');
    await leaveField();
    await waitFor(() => expect(others()).toHaveTextContent('Jordan B.78'));
    expect(sent()).toEqual([{ enabled: true, displayName: undefined }]);
    expect(field().props.placeholder).toBe('Jordan B.');
    expect(screen.getByText('Up to 40 characters. Blank uses your first name and last initial.')).toBeTruthy();
  });

  it.each(['Jordan B.', 'Member', 'jordan@example.org'])('no chosen name (the board has "%s"): the field stays empty', async (name) => {
    Object.assign(server, { on: true, usual: name });
    await open();
    expect(field().props.value).toBe('');
    await leaveField();
    expect(sent()).toEqual([]);
  });

  it('a person without a name reads no "Member" in the field, not as its hint either', async () => {
    mockUser.current = { id: 'self', name: 'jordan@example.org', email: 'jordan@example.org', coach_id: 'coach' };
    server.usual = 'jordan@example.org';
    server.on = true;
    await open();
    expect(others()).toHaveTextContent('Member78');
    expect(field().props.value).toBe('');
    expect(field().props.placeholder).toBeUndefined();
  });

  it('is saved when the field is left, with a tick that goes as soon as the name changes again; there is no save button', async () => {
    server.on = true;
    await open();
    await type(' Morning Lifter ');
    expect(sent()).toEqual([]);
    expect(screen.queryByText(/^Save/)).toBeNull();
    await leaveField();
    await waitFor(() => expect(others()).toHaveTextContent('Morning Lifter78'));
    expect(sent()).toEqual([{ enabled: true, displayName: 'Morning Lifter' }]);
    expect(screen.getByTestId('leaderboard-settings-saved').props.accessibilityLabel).toBe('Saved');
    await type('Morning Lifter 2');
    expect(screen.queryByTestId('leaderboard-settings-saved')).toBeNull();
  });

  it('no tick for a name that was typed on while the save was under way', async () => {
    server.on = true;
    await open();
    const answer = slowServer();
    await type('Morning');
    await leaveField();
    await type('Morning Lifter');
    await answer();
    await waitFor(() => expect(others()).toHaveTextContent('Morning78'));
    expect(screen.queryByTestId('leaderboard-settings-saved')).toBeNull();
    expect(field().props.value).toBe('Morning Lifter');
  });

  it('the keyboard put away with the phone\'s own key leaves the field too', async () => {
    const hidden: Array<() => void> = [];
    const listen = jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, run: () => void) => {
      if (name === 'keyboardDidHide') hidden.push(run);
      return { remove: () => {} };
    }) as never);
    const blur = jest.mocked(TextInput.prototype.blur);
    await open();
    expect(blur).not.toHaveBeenCalled();
    await act(async () => { hidden.forEach((run) => run()); });
    expect(blur).toHaveBeenCalledTimes(1);
    listen.mockRestore();
  });

  it('a refused name: the reason, the name still in the field, the old name still on the board', async () => {
    Object.assign(server, { on: true, name: 'Morning Lifter', fails: refusal });
    await open();
    await type('Bad words');
    await leaveField();
    expect(await screen.findByText(REASON)).toBeTruthy();
    expect(screen.getByTestId('leaderboard-settings-problem').props.accessibilityRole).toBe('alert');
    expect(field().props.value).toBe('Bad words');
    expect(others()).toHaveTextContent('Morning Lifter78');
    expect(screen.queryByTestId('leaderboard-settings-saved')).toBeNull();
    expect(toggle().props.value).toBe(true);
    await type('Bad word');
    expect(screen.queryByText(REASON)).toBeNull();
  });

  it('typed in private it is saved nowhere; it goes with the switch', async () => {
    await open();
    await type('Morning Lifter');
    await leaveField();
    expect(sent()).toEqual([]);
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
    await flip(true);
    await waitFor(() => expect(others()).toHaveTextContent('Morning Lifter78'));
    expect(sent()).toEqual([{ enabled: true, displayName: 'Morning Lifter' }]);
  });

  it('a name on its way never turns on again what the switch turned off', async () => {
    server.on = true;
    await open();
    const answer = slowServer();
    await type('Morning Lifter');
    await leaveField(); // the save of the name is under way
    await flip(false);
    await leaveField(); // left again, with the switch already off
    expect(sent()).toHaveLength(1); // the switch goes after the name, never past it
    await answer();
    await waitFor(() => expect(others()).toHaveTextContent(/^Nothing\. You are private\./));
    expect(sent().map((b) => b.enabled)).toEqual([true, false]);
    expect(server.on).toBe(false);
  });
});

const NOT_SAVED = 'Could not save your preference. Try again.';

describe('a save with no answer: the board is asked once more, in silence', () => {
  /** Holds every read of the board until the returned function is called. */
  function slowBoard(): () => Promise<void> {
    let go = () => {};
    server.slowRead = new Promise<void>((resolve) => { go = resolve; });
    return async () => { server.slowRead = null; await act(async () => { go(); }); };
  }

  it('shared, and only the yes was lost: until the board has answered the page claims nothing, then it shows the row', async () => {
    await open();
    await act(async () => { fireEvent(field(), 'focus'); });
    server.lost = true;
    const answer = slowBoard();
    await flip(true);
    expect(screen.queryByText(/private/)).toBeNull();
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
    expect(screen.getByTestId('leaderboard-settings-loading')).toBeTruthy();
    await answer();
    expect(others()).toHaveTextContent('Jordan B.78');
    expect(toggle().props).toMatchObject({ value: true });
    expect(screen.queryByTestId('leaderboard-settings-problem')).toBeNull();
    expect(StyleSheet.flatten(field().parent!.props.style).borderWidth).toBe(1); // the field is not in use any more
    expect(sent()).toHaveLength(1);
  });

  it.each([[true, 'Morning Lifter78'], [false, /^Nothing\. You are private\./]])(
    'shared (the server took it: %s), and the board does not answer either: "did not load", never "private"; Try again keeps the typed name', async (took, row) => {
      await open();
      await type('Morning Lifter');
      Object.assign(server, { lost: took, fails: took ? null : () => http(500), down: true });
      await flip(true);
      expect(await screen.findByText('Board settings did not load. Check your connection, then try again.')).toBeTruthy();
      expect(screen.queryByText(/private/)).toBeNull();
      server.down = false;
      await fireEvent.press(screen.getByLabelText('Retry loading board settings'));
      await waitFor(() => expect(others()).toHaveTextContent(row));
      expect(toggle().props.value).toBe(took);
      expect(field().props.value).toBe('Morning Lifter');
      expect(screen.queryByTestId('leaderboard-settings-problem')).toBeNull();
    });

  it('stopped, and only the yes was lost: private, and no reason', async () => {
    Object.assign(server, { on: true, lost: true });
    await open();
    await flip(false);
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
    expect(toggle().props.value).toBe(false);
    expect(screen.queryByTestId('leaderboard-settings-problem')).toBeNull();
  });

  it('stopped, and the board does not answer either: the row stays as it was, with the reason', async () => {
    server.on = true;
    await open();
    Object.assign(server, { lost: true, down: true });
    await flip(false);
    expect(others()).toHaveTextContent('Jordan B.78');
    expect(toggle().props.value).toBe(true);
    expect(screen.getByText(NOT_SAVED)).toBeTruthy();
  });

  it('a name, and only the yes was lost: the row and the tick, and Back goes at once', async () => {
    Object.assign(server, { on: true, lost: true });
    await open();
    await type('Quiet One');
    await leaveField();
    expect(others()).toHaveTextContent('Quiet One78');
    expect(screen.getByTestId('leaderboard-settings-saved')).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-settings-problem')).toBeNull();
    await back();
    expect(here()).toBe('Leaderboard');
    expect(sent()).toHaveLength(1);
  });

  it('a name that was not saved, and the board has stopped sharing since (another phone): the page says private', async () => {
    server.on = true;
    await open();
    Object.assign(server, { on: false, fails: () => http(500) });
    await type('Quiet One');
    await leaveField();
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
    expect(toggle().props.value).toBe(false);
    expect(field().props.value).toBe('Quiet One');
  });
});

describe('the switch and the name together', () => {
  it('a second tap while the first is on its way changes nothing', async () => {
    server.on = true;
    await open();
    const answer = slowServer();
    await flip(false);
    await flip(true);
    expect(toggle().props.value).toBe(false);
    await answer();
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
    expect(sent().map((b) => b.enabled)).toEqual([false]);
  });

  it('a stop that failed keeps its reason: the name in the field is not sent by the keyboard, by Back or by another page', async () => {
    server.on = true;
    await open();
    await type('Morning Lifter');
    server.fails = () => http(500);
    await flip(false);
    server.fails = null;
    await leaveField(); // the keyboard goes down after the answer
    await act(async () => { nav.navigate('Other'); });
    await back();
    expect(screen.getByText(NOT_SAVED)).toBeTruthy();
    expect(sent().map((b) => b.enabled)).toEqual([false]);
    await back();
    expect(here()).toBe('Leaderboard');
    expect(sent()).toHaveLength(1);
  });

  it('a name typed anew after that is a new word: it is saved', async () => {
    server.on = true;
    await open();
    await type('Morning Lifter');
    server.fails = () => http(500);
    await flip(false);
    server.fails = null;
    await type('Morning');
    expect(screen.getByText(NOT_SAVED)).toBeTruthy();
    await type('Morning Lifter');
    await leaveField();
    expect(others()).toHaveTextContent('Morning Lifter78');
    expect(screen.queryByText(NOT_SAVED)).toBeNull();
  });
});

describe('leaving the page right after the switch', () => {
  it.each([[true], [false]])('Back waits for the answer, then goes (shared before: %s)', async (was) => {
    server.on = was;
    await open();
    const answer = slowServer();
    await flip(!was);
    await back();
    expect(here()).toBe('LeaderboardSettings');
    await answer();
    expect(here()).toBe('Leaderboard');
    expect(server.on).toBe(!was);
    expect(sent()).toHaveLength(1);
  });

  it.each([[true], [false]])('a switch that was not saved is told first; the next Back goes (shared before: %s)', async (was) => {
    server.on = was;
    await open();
    const answer = slowServer();
    server.fails = () => http(500);
    await flip(!was);
    await back();
    await answer();
    expect(here()).toBe('LeaderboardSettings');
    expect(screen.getByText(NOT_SAVED)).toBeTruthy();
    await back();
    expect(here()).toBe('Leaderboard');
  });

  it('it waits for the second look too', async () => {
    await open();
    server.lost = true;
    let go = () => {};
    server.slowRead = new Promise<void>((resolve) => { go = resolve; });
    await flip(true);
    await back();
    expect(here()).toBe('LeaderboardSettings');
    await act(async () => { go(); });
    expect(here()).toBe('Leaderboard');
  });

  it('a second Back waits for nothing', async () => {
    server.on = true;
    await open();
    const answer = slowServer();
    await flip(false);
    await back();
    await back();
    expect(here()).toBe('Leaderboard');
    await answer();
    expect(server.on).toBe(false);
  });
});

describe('leaving the page with a changed name', () => {
  it('saves it first: Back waits for the answer, then goes', async () => {
    server.on = true;
    await open();
    await type('Morning Lifter');
    const answer = slowServer();
    await back();
    expect(here()).toBe('LeaderboardSettings');
    await answer();
    await waitFor(() => expect(here()).toBe('Leaderboard'));
    expect(sent()).toEqual([{ enabled: true, displayName: 'Morning Lifter' }]);
    expect(server.name).toBe('Morning Lifter');
  });

  it.each([['refused', refusal, REASON], ['not saved', () => http(500), 'Could not save your display name. Try again.']])(
    'a name that is %s keeps the person on the page with the reason; the next Back goes', async (_what, fails, reason) => {
      Object.assign(server, { on: true, name: 'Morning Lifter', fails });
      await open();
      await type('Bad words');
      await back();
      expect(await screen.findByText(reason)).toBeTruthy();
      expect(here()).toBe('LeaderboardSettings');
      expect(field().props.value).toBe('Bad words');
      expect(others()).toHaveTextContent('Morning Lifter78');
      await back();
      expect(here()).toBe('Leaderboard');
      expect(sent()).toHaveLength(1);
      expect(server.name).toBe('Morning Lifter');
    });

  it('a second Back waits for nothing, and goes one page only', async () => {
    server.on = true;
    await open();
    await type('Morning Lifter');
    const answer = slowServer();
    await back();
    await back();
    expect(here()).toBe('Leaderboard');
    await act(async () => { nav.navigate('Other'); });
    await answer();
    expect(here()).toBe('Other');
    expect(server.name).toBe('Morning Lifter');
  });

  it('nothing changed, or private: Back goes at once and sends nothing', async () => {
    await open();
    await type('Morning Lifter');
    await back();
    expect(here()).toBe('Leaderboard');
    expect(sent()).toEqual([]);
  });

  it('another page in front saves it too', async () => {
    server.on = true;
    await open();
    await type('Morning Lifter');
    await act(async () => { nav.navigate('Other'); });
    await waitFor(() => expect(server.name).toBe('Morning Lifter'));
  });
});

describe('what counts, and what is never shown', () => {
  it('the percent numbers add up to 100 and are the server\'s', () => {
    const parts = (settings as unknown as { SCORE_PARTS: Record<string, number> }).SCORE_PARTS;
    expect(parts).toEqual({ checkIns: 30, workouts: 25, meals: 20, messages: 15, streak: 10 });
    expect(Object.values(parts).reduce((a, b) => a + b, 0)).toBe(100);
    const src = fs.readFileSync(path.join(ROOT, 'src', 'screens', 'client', 'LeaderboardSettingsScreen.tsx'), 'utf8');
    expect(src.match(/\b(30|25|20|15|10)%/g)).toBeNull(); // once, in the constant
  });

  it('one line each, with the coach by first name', async () => {
    await open();
    expect(screen.getByText('What counts, last 30 days')).toBeTruthy();
    expect(await screen.findByText('Check-ins 30%, workouts logged 25%, meals logged 20%, messages with Sam 15%, check-in streak 10%.')).toBeTruthy();
    expect(screen.getByText('Never shown')).toBeTruthy();
    expect(screen.getByText('Body weight, body fat, money, and health data you have not shared.')).toBeTruthy();
  });

  it.each(['no coach', 'a closed chat'])('%s: "your coach", and the page works', async (why) => {
    if (why === 'no coach') mockUser.current = { id: 'self', name: 'Jordan Blake' };
    else server.closed = true;
    await open();
    await waitFor(() => expect(screen.getByText(/messages with your coach 15%/)).toBeTruthy());
    expect(screen.queryByText(/Sam/)).toBeNull();
    expect(others()).toHaveTextContent(/^Nothing\. You are private\./);
  });

  it('opened at "what counts": it goes there at once, and so does the screen reader', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    await open({ at: 'what-counts' });
    jest.useFakeTimers();
    try {
      expect(focus).not.toHaveBeenCalled();
      const part = screen.getByTestId('leaderboard-settings-what-counts');
      await act(async () => { fireEvent(part, 'layout', { nativeEvent: { layout: { x: 0, y: 420, width: 312, height: 88 } } }); });
      await act(async () => { jest.advanceTimersByTime(600); });
      expect(focus).toHaveBeenCalledTimes(1);
      expect(focus.mock.calls[0][1]).toBe('focus');
      // Lines above that grow later do not take the person there again.
      await act(async () => { fireEvent(part, 'layout', { nativeEvent: { layout: { x: 0, y: 460, width: 312, height: 88 } } }); });
      await act(async () => { jest.advanceTimersByTime(600); });
      expect(focus).toHaveBeenCalledTimes(1);
    } finally {
      focus.mockRestore();
      jest.useRealTimers();
    }
  });

  it('opened from the sliders it stays at the top', async () => {
    const focus = jest.spyOn(AccessibilityInfo, 'sendAccessibilityEvent').mockImplementation(() => {});
    await open();
    expect(screen.getByTestId('leaderboard-settings-what-counts').props.onLayout).toBeUndefined();
    expect(focus).not.toHaveBeenCalled();
    focus.mockRestore();
  });
});

describe('the page itself', () => {
  it('did not load: says so and offers Try again, and never claims the person is private', async () => {
    server.down = true;
    await open(undefined, 'leaderboard-settings-error');
    expect(screen.getByText('Board settings did not load. Check your connection, then try again.')).toBeTruthy();
    expect(screen.queryByTestId('leaderboard-opt-in-switch')).toBeNull();
    expect(screen.queryByText(/private/)).toBeNull();
    expect(screen.getByTestId('leaderboard-settings-back')).toBeTruthy();
    server.down = false;
    await fireEvent.press(screen.getByLabelText('Retry loading board settings'));
    expect(await screen.findByTestId('leaderboard-opt-in-switch')).toBeTruthy();
  });

  type Json = { type?: string; props?: Record<string, unknown>; children?: Array<Json | string> | null };
  const nodes = (n: unknown, out: Json[] = []): Json[] => {
    if (Array.isArray(n)) n.forEach((c) => nodes(c, out));
    else if (n && typeof n === 'object') { out.push(n as Json); nodes((n as Json).children, out); }
    return out;
  };

  it.each(['private', 'shared', 'refused', 'error'])('%s: no style names a font App.tsx does not load', async (state) => {
    const app = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
    const loaded = new Set(/useFonts\(\{([^}]*)\}/.exec(app)![1].match(/\w+_\d+\w+/g));
    expect(loaded.size).toBe(6);
    server.on = state !== 'private';
    if (state === 'refused') server.fails = refusal;
    server.down = state === 'error';
    await open(undefined, state === 'error' ? 'leaderboard-settings-error' : undefined);
    if (state === 'refused') { await type('Bad words'); await leaveField(); await screen.findByText(REASON); }
    const fonts = nodes(screen.toJSON()).map((n) => (StyleSheet.flatten(n.props?.style as never) as { fontFamily?: string } | undefined)?.fontFamily).filter(Boolean);
    expect(fonts.length).toBeGreaterThan(3);
    expect(fonts.filter((f) => !loaded.has(String(f)))).toEqual([]);
  });

  it('360 wide at 130 percent: every word of the page may take another line, and no box holds a fixed height around one', async () => {
    Object.assign(server, { on: true, name: 'Jordan Alexander Blake-Montgomery-Harris' });
    await open();
    const scroll = nodes(screen.toJSON()).find((n) => n.type === 'RCTScrollView')!;
    const inside = nodes(scroll);
    const texts = inside.filter((n) => n.type === 'Text');
    expect(texts.length).toBeGreaterThan(8);
    expect(texts.filter((n) => n.props?.numberOfLines || n.props?.maxFontSizeMultiplier || n.props?.allowFontScaling === false)).toEqual([]);
    const fixed = inside.filter((n) => typeof (StyleSheet.flatten(n.props?.style as never) as { height?: unknown } | undefined)?.height === 'number' && nodes(n).some((c) => c.type === 'Text'));
    expect(fixed).toEqual([]);
    for (const id of ['leaderboard-settings-toggle-row', 'leaderboard-settings-name-input']) {
      expect((StyleSheet.flatten(screen.getByTestId(id).props.style) as { minHeight: number }).minHeight).toBeGreaterThanOrEqual(44);
    }
  });

  it('an iPhone says the reason and "Saved" aloud', async () => {
    expect(Platform.OS).toBe('ios');
    const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
    Object.assign(server, { on: true, fails: refusal });
    await open();
    await type('Bad words');
    await leaveField();
    await waitFor(() => expect(say).toHaveBeenLastCalledWith(REASON));
    server.fails = null;
    await type('Morning Lifter');
    await leaveField();
    await waitFor(() => expect(say).toHaveBeenLastCalledWith('Saved'));
    say.mockRestore();
  });
});
