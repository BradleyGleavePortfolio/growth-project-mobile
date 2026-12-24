/**
 * PLAN-DAY-SEND-M: a coach changes one day of one client and sends it. The real page, exercise page, search sheet, draft
 * and navigator run here; only the server, the names of the exercises and the signed-in coach are made up.
 */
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
const box = () => screen.getByTestId('plan-note-box');
const write = (words: string) => fireEvent.changeText(box(), words);
const done = () => fireEvent.press(screen.getByTestId('plan-note-done'));
const plainOf = (p: Part | string): Part | string => (typeof p === 'string' ? p : { type: p.type, props: p.props, children: (p.children ?? []).map(plainOf) });

it('N1 the note goes to the open one of two workouts, and to no other', async () => {
  read = () => week([TUE, { ...PUSH, note: 'Theirs.' }, THU]);
  await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', workoutId: 'extra' }));
  await titled('Push day');
  await fireEvent.press(link()!);
  expect([box().props.value, there('Push day')]).toEqual(['Theirs.', 2]);
  await write('Mine.\n\nTwo lines. ');
  await done();
  put.mockResolvedValue(answer({ ...PUSH, note: 'Mine.\n\nTwo lines.', version: 'p2' }));
  await send();
  expect([sent()[0].url, sent()[0].body, kept()?.days.map((d) => d.note)]).toEqual(['/coach/clients/c1/plan-days/extra', { version: 'v1', note: 'Mine.\n\nTwo lines.' }, [null, 'Mine.\n\nTwo lines.', null]]);
});
it('N2 a read that brings another note while the coach types changes nothing in the box nor in what is sent; refused, the other note is there', async () => {
  await show();
  await fireEvent.press(link()!);
  await write('Mine.');
  read = () => week([{ ...TUE, note: 'Theirs.', version: 'v7' }, THU]);
  await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
  await tick();
  expect([kept()?.days[0].note, box().props.value]).toEqual(['Theirs.', 'Mine.']);
  await write('Mine, longer.');
  await done();
  put.mockRejectedValue(refusal(409, 'day_changed'));
  await send();
  expect([sent()[0].body, button(), arrow()]).toEqual([{ version: 'v1', note: 'Mine, longer.' }, null, null]);
  await fireEvent.press(link()!);
  expect(box().props.value).toBe('Theirs.');
});
it('N3 no answer: the note stays, the same request under the same key; one more letter has its own', async () => {
  put.mockRejectedValue(LOST);
  await show();
  await fireEvent.press(link()!); await write('Go slow.'); await done();
  await send(); await send();
  await fireEvent.press(link()!);
  expect(box().props.value).toBe('Go slow.');
  await write('Go slow. '); await done(); await send();
  await fireEvent.press(link()!); await write('Go slower.'); await done(); await send();
  const s = sent();
  expect([s[1], s[2], s[3].key === s[0].key, s[3].body]).toEqual([s[0], s[0], false, { version: 'v1', note: 'Go slower.' }]);
});
it('N4 signed out with the page of the note open: it closes and its words are gone', async () => {
  await show();
  await fireEvent.press(link()!); await write('Go slow.');
  mockCoach = { id: 'kim', name: 'Kim Park' };
  await act(async () => { authEvents.emit('login'); });
  expect([page(), button(), arrow()]).toEqual([null, null, null]);
  await fireEvent.press(link()!);
  expect(box().props.value).toBe('');
});
it('N5 a hundred letters, taken out again by hand: nothing to send, no question on Back; the visit itself leaves no step', async () => {
  await show();
  await fireEvent.press(link()!);
  for (let i = 1; i <= 100; i += 1) await write('x'.repeat(i));
  await write('');
  await done();
  expect([card(), button(), arrow()]).toEqual([null, null, null]);
  await tap('Back');
  expect([there('Elsewhere'), asked().mock.calls.length]).toEqual([1, 0]);
});
it('N6 the words beside the name on four phones with three sizes of text: whole, 44 high, inside the sides, never over the name', async () => {
  const bad: unknown[] = [];
  for (const name of ['Full body A', 'Push', 'Upper body strength', 'Oberkoerperkraftausdauertraining']) {
    read = () => week([{ ...TUE, name, note: 'x' }, THU]);
    client.clear();
    nav = createNavigationContainerRef();
    await render(app({ clientId: 'c1', clientName: 'Jordan Reyes' }));
    await titled(name);
    for (const width of [320, 360, 375, 390]) for (const fontScale of [1, 1.3, 2]) {
      const all = onPhone([plainOf(screen.getByTestId('plan-day') as unknown as Part) as Part], { width, height: 1200, fontScale });
      const [title, open] = ['plan-day-title', 'plan-note-open'].map((id) => all.find((p) => p.part.props.testID === id)!);
      const over = open.y < title.y + title.height - 1 && open.x < title.x + title.width;
      if (open.height < 44 || open.x < 24 || open.x + open.width > width - 23 || title.x + title.width > width - 23 || over) bad.push({ name, width, fontScale, title: [title.x, title.y, title.width, title.height], open: [open.x, open.y, open.width, open.height] });
    }
    await cleanup();
  }
  expect(bad).toEqual([]);
}, 240_000);
