import { readFileSync, readdirSync } from 'fs';
import * as path from 'path';
import React from 'react';
import { AccessibilityInfo, Alert, AppState, ScrollView, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { authEvents } from '../../../../utils/authEvents';
import ClientPlanScreen from '../ClientPlanScreen';
import { changeRow, openDraft, saveBody } from '../planDraft';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';

let mockCoach: { id: string; name: string } | null;
const mockChat = jest.fn();
const mockSearch = jest.fn();
const NAMES: Record<string, string> = { squat: 'Back squat', bench: 'Bench press', pull: 'Pull-up', push: 'Push-up', bridge: 'Glute bridge' };
const mockNames = NAMES;
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn() } }));
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: (p: unknown) => mockSearch(p), getById: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: () => ({ names: mockNames, loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => mockCoach }));
jest.mock('../../../../navigation/coachInbox', () => ({ openInboxChat: (_: unknown, ...to: unknown[]) => mockChat(...to) }));

const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
const day = (id: string, date: string, name: string, more: Partial<PlanDay> = {}): PlanDay => ({
  id, day: date, name, type: 'strength', program: null, program_day: null, state: 'open', can_change: true, version: 'v1', note: null,
  kept_earlier: false, exercises: [row(1, 'squat', { weight_lbs: 185 }), row(2, 'pull', { superset_group_id: 'g' }), row(3, 'push', { superset_group_id: 'g' })], removed: [], ...more,
});
const TUE = day('tue', '2026-10-13', 'Full body A');
const PUSH = day('extra', '2026-10-13', 'Push day');
const THU = day('thu', '2026-10-15', 'Lower body', { version: 't1' });
const week = (days: PlanDay[], more: Partial<PlanWeek> = {}): PlanWeek => ({ week_start: '2026-10-12', today: '2026-10-13', can: ['save'], days, ...more });
/** Tuesday as the server has it after "3 sets of 11" was saved. */
const SAVED = { ...TUE, version: 'v2', exercises: [row(1, 'squat', { weight_lbs: 185, reps_or_duration_seconds: 11, was: { reps_or_duration_seconds: 10 } }), ...TUE.exercises.slice(1)] };
const answer = (d: PlanDay = SAVED, changed = [d.id]) => ({ data: { change_id: 'c', day: d, changed, stayed: [] } });
const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const LOST = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });

const get = api.get as jest.Mock;
const put = api.put as jest.Mock;
let read: (client: string, asked: string) => unknown;
let client: QueryClient;
let nav: ReturnType<typeof createNavigationContainerRef>;
let scrolls: jest.SpyInstance[];
let foreground: Array<(s: string) => void>;
const Stack = createNativeStackNavigator();
const Elsewhere = () => <Text>Elsewhere</Text>;
const app = (params: object) => (
  <QueryClientProvider client={client}>
    <NavigationContainer ref={nav} initialState={{ routes: [{ name: 'Clients' }, { name: 'ClientPlan', params }] }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Clients" component={Elsewhere} /><Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} /><Stack.Screen name="Chat" component={Elsewhere} />
      </Stack.Navigator>
    </NavigationContainer>
  </QueryClientProvider>
);
const show = async (params: object = {}) => {
  const view = await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', ...params }));
  await titled('Full body A');
  return view;
};
const titled = (words: string) => waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent(words));
const tap = (label: string | RegExp) => fireEvent.press(screen.getByLabelText(label));
const there = (words: string | RegExp) => screen.queryAllByText(words).length;
const button = () => screen.queryByTestId('plan-send');
const card = () => screen.queryByTestId('plan-send-card');
const arrow = () => screen.queryByLabelText('Undo last change');
const SQUAT = /^Back squat, 3 sets of/;
/** Opens the squat, taps plus on the reps, and is back on the day. */
const more = async (times = 1) => {
  await tap(SQUAT);
  for (let i = 0; i < times; i += 1) await tap('Increase reps');
  await fireEvent.press(screen.getByTestId('plan-exercise-done'));
};
const send = () => fireEvent.press(screen.getByTestId('plan-send'));
/** Taps that come before the first one is drawn. */
const fast = (times: number, then: () => void) => act(async () => { const { onClick } = screen.getByTestId('plan-send').props; for (let i = 0; i < times; i += 1) onClick({ stopPropagation: () => undefined }); then(); });
/** A store that has read tells its pages a moment later. */
const tick = () => act(async () => { await jest.advanceTimersByTimeAsync(100); });
/** An answer that has not come yet. */
const later = () => { const it: { come: (a: unknown) => Promise<void>; fail: (e: unknown) => Promise<void> } = {} as never; const p = new Promise((yes, no) => { it.come = (a) => act(async () => yes(a)); it.fail = (e) => act(async () => no(e)); }); return Object.assign(it, { p }); };
const sent = () => put.mock.calls.map(([url, body, config]) => ({ url, body, key: config.headers['Idempotency-Key'] }));
const kept = (id = 'c1') => client.getQueryData<PlanWeek>(['coach-client-plan', id, '2026-10-12']);
const asked = () => Alert.alert as jest.Mock;
const choose = async (what: string) => { const [title, , buttons] = asked().mock.calls.pop(); expect(title).toBe('Discard changes?'); await act(async () => buttons.find((b: { text: string }) => b.text === what).onPress?.()); };
const spoken = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.flat();

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } }); // as the app's own
  nav = createNavigationContainerRef();
  mockCoach = { id: 'sam', name: 'Sam Carter' };
  mockChat.mockReset();
  mockSearch.mockReset().mockResolvedValue({ data: { items: [{ id: 'bridge', name: 'glute bridge', bodyPart: 'glutes' }], nextCursor: null, total: 1 } });
  read = () => week([TUE, THU]);
  get.mockReset().mockImplementation(async (url: string, config?: { params?: { week?: string } }) => ({ data: await read(url.split('/')[3], config?.params?.week ?? 'now') }));
  put.mockReset().mockResolvedValue(answer());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  foreground = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => { foreground.push(cb as never); return { remove: () => { foreground = foreground.filter((f) => f !== cb); } } as never; });
  scrolls = (['scrollTo', 'scrollToEnd'] as const).map((how) => jest.spyOn((ScrollView as unknown as { prototype: Record<string, jest.Mock> }).prototype, how));
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

const link = () => screen.queryByTestId('plan-note-open');
const page = () => screen.queryByTestId('plan-note-page');
const write = (words: string) => fireEvent.changeText(screen.getByTestId('plan-note-box'), words);
const done = () => fireEvent.press(screen.getByTestId('plan-note-done'));
const openNote = async () => { await fireEvent.press(link()!); };
const note = async (words: string) => { await openNote(); await write(words); await done(); };
const front = async () => { await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); }); await tick(); };

describe('LS: the note', () => {
  it('N1 the answer lost, then the same note again: one key, the same words; then one letter more: a new key', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await note('Go slow.');
    await send();
    expect([!!button(), card()]).not.toEqual([false, null]);
    await openNote();
    expect(screen.getByTestId('plan-note-box').props.value).toBe('Go slow.');
    await done();
    await send();
    expect(sent()[1]).toEqual(sent()[0]);
    await note('Go slow..');
    await send();
    expect([sent()[2].key === sent()[0].key, sent()[2].body]).toEqual([false, { version: 'v1', note: 'Go slow..' }]);
  });
  it('N2 a finish while the note is typed: the words go out with Send, the refusal says so, nothing of the note stays', async () => {
    await show();
    await openNote();
    await write('Go slow.');
    read = () => week([{ ...TUE, version: 'v3', state: 'done', can_change: false }, THU]);
    await front();
    expect([!!page(), screen.getByTestId('plan-note-box').props.value]).toEqual([true, 'Go slow.']);
    await done();
    put.mockRejectedValue(refusal(409, 'day_done'));
    await send();
    expect([link(), button(), there('Done.'), sent().length]).toEqual([null, null, 1, 1]);
  });
  it('N3 two phones: this one writes over a note it never saw: refused, and the note of the other phone shows', async () => {
    await show();
    await openNote();
    read = () => week([{ ...TUE, version: 'v5', note: 'From the other phone.' }, THU]);
    await front();
    await write('Go slow.');
    await done();
    put.mockRejectedValue(refusal(409, 'day_changed'));
    await send();
    expect(sent()[0].body.version).toBe('v1');
    await openNote();
    expect(screen.getByTestId('plan-note-box').props.value).toBe('From the other phone.');
  });
  it('N4 somebody else signs in while the note is open: nothing of it is left', async () => {
    await show();
    await openNote();
    await write('Go slow.');
    mockCoach = { id: 'kim', name: 'Kim Park' };
    await act(async () => { authEvents.emit('login'); });
    await tick();
    expect([page(), button(), card(), there('Go slow.')]).toEqual([null, null, null, 0]);
  });
  it('N5 another client opens while the note is open: the note is not over the other client', async () => {
    await show();
    await openNote();
    await write('Go slow.');
    read = () => week([{ ...TUE, name: 'Legs' }]);
    await act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never));
    await titled('Legs');
    expect([page(), button(), link()?.props.children !== undefined]).toEqual([null, null, true]);
    expect(link()).toHaveTextContent('Add a note');
  });
  it('N6 Done tapped twice, the words tapped twice: one page, one step, no request', async () => {
    await show();
    const { onClick } = link()!.props;
    await act(async () => { onClick({ stopPropagation: () => undefined }); onClick({ stopPropagation: () => undefined }); });
    expect(screen.getAllByTestId('plan-note-page').length).toBe(1);
    await write('Go slow.');
    const again = screen.getByTestId('plan-note-done').props.onClick;
    await act(async () => { again({ stopPropagation: () => undefined }); again({ stopPropagation: () => undefined }); });
    await tap('Undo last change');
    expect([arrow(), button(), put.mock.calls.length]).toEqual([null, null, 0]);
  });
  it('N7 five opens without a change and one change set back by hand: nothing to send', async () => {
    read = () => week([{ ...TUE, note: 'Go slow.\nRest more.' }, THU]);
    await show();
    for (let i = 0; i < 5; i += 1) { await openNote(); await done(); }
    expect([arrow(), button()]).toEqual([null, null]);
    await note('Go slow.');
    await note('Go slow.\nRest more.');
    expect([!!arrow(), button(), card()]).toEqual([true, null, null]);
    await tap('Thursday 15, planned, Lower body');
    expect(asked()).not.toHaveBeenCalled();
  });
  it('N8 500 letters with faces, line breaks and spaces around go as the server takes them', async () => {
    await show();
    const words = `  ${'\ud83d\ude42'.repeat(100)}\n${'x'.repeat(290)}  `;
    await note(words);
    await send();
    const out = sent()[0].body.note as string;
    expect([out, out.length <= 500, Object.keys(sent()[0].body)]).toEqual([words.trim(), true, ['version', 'note']]);
  });
  it('N9 a note and a change of an exercise and a discard: all gone; the day as the server has it', async () => {
    await show();
    await more();
    await note('Go slow.');
    await tap('Thursday 15, planned, Lower body');
    expect(asked()).toHaveBeenCalledTimes(1);
    const buttons = asked().mock.calls[0][2] as { text: string; onPress?: () => void }[];
    await act(async () => { buttons[1].onPress!(); });
    await titled('Lower body');
    await tap('Tuesday 13, today, Full body A');
    expect([link()?.props.children !== undefined, there('3 \u00d7 11'), button()]).toEqual([true, 0, null]);
    expect(link()).toHaveTextContent('Add a note');
  });
  it('N10 the second read after a refusal is on its way when somebody else signs in: nothing is said there', async () => {
    await show();
    await note('Go slow.');
    const second = later();
    put.mockRejectedValue(refusal(409, 'day_changed'));
    read = () => second.p;
    await send();
    mockCoach = { id: 'kim', name: 'Kim Park' };
    await act(async () => { authEvents.emit('login'); });
    await second.come(week([TUE, THU]));
    await tick();
    expect([card(), spoken()]).toEqual([null, []]);
  });
  it('N11 two workouts on the day, one is chosen by itself and changed, a second one comes with a read: undo leaves this one open', async () => {
    await show();
    await more();
    read = () => week([TUE, PUSH, THU]);
    await front();
    await tap('Undo last change');
    expect(screen.getByTestId('plan-day-title').props.children).toBe('Full body A');
  });
});
