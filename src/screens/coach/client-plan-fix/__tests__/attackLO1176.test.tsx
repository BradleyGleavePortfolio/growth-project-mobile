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

const DONE_OLD = { ...TUE, version: 'v2', state: 'done' as const, can_change: false, kept_earlier: true };
const DID_NOT = 'That did not save. Check your connection, then try again.';
const reopen = async () => { await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); }); await tick(); };
const secs = async (n: number) => { for (let i = 0; i < n; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(1_000); }); };

it('L1 the phone is put down after Send and taken up again: the day is done by then, and nothing says the client will still see the change', async () => {
  await show();
  await more();
  await send();
  expect(there('Changed for Jordan')).toBe(1);
  read = () => week([DONE_OLD, THU]);
  await reopen();
  expect(there('Jordan trained the version from before your change.')).toBe(1);
  expect(there(/sees the change the next time this workout opens/)).toBe(0);
});
it('L1b the same when the client left the day out', async () => {
  await show();
  await more();
  await send();
  read = () => week([{ ...SAVED, state: 'left_out', can_change: false }, THU]);
  await reopen();
  expect(there('Jordan left this day out.')).toBe(1);
  expect(there(/sees the change the next time this workout opens/)).toBe(0);
});
it('L2 the answer was lost but the server has the change; the coach takes the step back: the page shows what the client has', async () => {
  put.mockImplementation(async () => { read = () => week([SAVED, THU]); throw LOST; });
  await show();
  await more();
  await send();
  expect(there(DID_NOT)).toBe(1);
  await tap('Undo last change');
  await secs(60);
  expect({ says: [there('3 \u00d7 10'), there('3 \u00d7 11')], button: !!button(), reads: get.mock.calls.length }).toEqual({ says: [2, 1], button: false, reads: 2 });
});
it('L2b the same with another day and Discard changes, and back', async () => {
  put.mockImplementation(async () => { read = () => week([SAVED, THU]); throw LOST; });
  await show();
  await more();
  await send();
  await tap('Thursday 15, planned, Lower body');
  await choose('Discard changes');
  await titled('Lower body');
  await secs(60);
  await tap('Tuesday 13, today, Full body A');
  await titled('Full body A');
  await secs(5);
  expect({ marks: there('Changed for Jordan \u00b7 was 3 \u00d7 10'), reads: get.mock.calls.length }).toEqual({ marks: 1, reads: 2 });
});
it('L2c one more change after a lost answer that did save: what is said is true', async () => {
  let n = 0;
  put.mockImplementation(async () => { n += 1; if (n === 1) { read = () => week([SAVED, THU]); throw LOST; } throw refusal(409, 'day_changed'); });
  await show();
  await more();
  await send();
  await more();
  await send();
  expect([there('This day was changed somewhere else a moment ago. Here it is now. Make your change again.'), there('Changed for Jordan \u00b7 was 3 \u00d7 10'), there('3 \u00d7 12')]).toEqual([1, 1, 0]);
});
it('L3 the open one of two workouts is gone meanwhile: the line does not stand over the other one as if that were gone', async () => {
  read = () => week([TUE, PUSH, THU]);
  put.mockRejectedValue(refusal(404));
  await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', workoutId: 'tue' }));
  await titled('Full body A');
  await more();
  read = () => week([PUSH, THU]);
  await send();
  await tick();
  expect({ title: screen.getByTestId('plan-day-title').children.join(''), line: there("This workout is no longer on Jordan's plan.") }).not.toEqual({ title: 'Push day', line: 1 });
});
it('L4 the client is not the coach\'s any more when Send is tapped (403): not a matter of the connection', async () => {
  put.mockRejectedValue(refusal(403));
  read = () => week([TUE, THU]);
  await show();
  await more();
  read = () => { throw refusal(403); };
  await send();
  expect({ line: there(DID_NOT), failed: there('The plan did not load.'), button: !!button() }).toEqual({ line: 0, failed: 1, button: false });
});
it('L5 a workout of a coming week that the client moved since the last look opens where it stands now', async () => {
  const ahead = (d: string) => ({ ahead: [{ id: 'late', day: d, program_id: null, program_day: null, keys: [] }], ahead_complete: true });
  read = () => week([TUE, THU], ahead('2026-10-22'));
  await show();
  await cleanup();
  await secs(30);
  nav = createNavigationContainerRef();
  const LATE = day('late', '2026-10-23', 'Moved workout');
  read = (_c, w) => (w === '2026-10-19' ? week([LATE], { week_start: w, ...ahead('2026-10-23') }) : week([TUE, THU], ahead('2026-10-23')));
  await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', workoutId: 'late' }));
  await secs(5);
  expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Moved workout');
});
it('L5b the same, moved to this week', async () => {
  const ahead = (d: string) => ({ ahead: [{ id: 'late', day: d, program_id: null, program_day: null, keys: [] }], ahead_complete: true });
  read = () => week([TUE, THU], ahead('2026-10-22'));
  await show();
  await cleanup();
  await secs(30);
  nav = createNavigationContainerRef();
  const LATE = day('late', '2026-10-16', 'Moved workout');
  read = (_c, w) => (w === '2026-10-19' ? week([], { week_start: w, ...ahead('2026-10-16') }) : week([TUE, THU, LATE], ahead('2026-10-16')));
  await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', workoutId: 'late' }));
  await secs(5);
  expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Moved workout');
});
it('L6 the same page asked for another client by a tapped notice: an unsent change is not lost without a word', async () => {
  await show();
  await more();
  read = () => week([{ ...TUE, name: 'Legs' }]);
  await act(async () => nav.navigate('ClientPlan' as never, { clientId: 'c2', clientName: 'Riley Stone' } as never));
  await secs(2);
  expect({ asked: asked().mock.calls.length, title: screen.getAllByTestId('plan-day-title').map((t) => t.children.join('')), routes: nav.getRootState().routes.length }).toEqual({ asked: 1, title: ['Full body A'], routes: 2 });
});
it('L7 two quick taps on Back ask once', async () => {
  await show();
  await more();
  const back = screen.getByLabelText('Back').props.onClick;
  await act(async () => { back({ stopPropagation: () => undefined }); back({ stopPropagation: () => undefined }); });
  expect(asked().mock.calls.length).toBe(1);
});
it('L7b both of the two windows answered with Discard changes: one page back, not two', async () => {
  await show();
  await act(async () => nav.dispatch(StackActions.replace('Clients')));
  await act(async () => nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes' })));
  await act(async () => nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes', day: '2026-10-13' })));
  await tick();
  const n = nav.getRootState().routes.length;
  await more();
  const back = screen.getByLabelText('Back').props.onClick;
  await act(async () => { back({ stopPropagation: () => undefined }); back({ stopPropagation: () => undefined }); });
  const windows = asked().mock.calls.map(([, , b]) => b.find((x: { text: string }) => x.text === 'Discard changes'));
  for (const w of windows) await act(async () => w.onPress());
  expect({ windows: windows.length, gone: n - nav.getRootState().routes.length }).toEqual({ windows: 2, gone: 1 });
});
it('L8 a Wednesday with a missed Monday: today opens, Monday is missed and can be changed and sent, a week on and back is today', async () => {
  const MON = day('mon', '2026-10-12', 'Upper body', { state: 'missed', version: 'm1' });
  const WED = day('wed', '2026-10-14', 'Conditioning', { version: 'w1' });
  const TUE_DONE = { ...TUE, state: 'done' as const, can_change: false };
  read = (_c, w) => (w === '2026-10-19' ? week([day('n', '2026-10-20', 'Next one')], { week_start: w, today: '2026-10-14' }) : week([MON, TUE_DONE, WED, THU], { today: '2026-10-14' }));
  await render(app({ clientId: 'c1', clientName: 'Jordan Reyes' }));
  await titled('Conditioning');
  expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel).filter((l) => /^\w+day 1[2-8],/.test(l))).toEqual([
    'Monday 12, missed, Upper body', 'Tuesday 13, done, Full body A', 'Wednesday 14, today, Conditioning', 'Thursday 15, planned, Lower body', 'Friday 16, rest day', 'Saturday 17, rest day', 'Sunday 18, rest day']);
  await tap('Next week');
  await titled('Next one');
  await tap('Previous week');
  await titled('Conditioning');
  await tap('Monday 12, missed, Upper body');
  await titled('Upper body');
  expect(there('Mon, Oct 12')).toBe(1);
  await more();
  put.mockResolvedValue(answer({ ...MON, version: 'm2', exercises: SAVED.exercises }));
  await send();
  expect([sent()[0].url, sent()[0].body.version, there('Changed for Jordan'), there('Upper body')]).toEqual(['/coach/clients/c1/plan-days/mon', 'm1', 1, 1]);
});
it('L9 two workouts today, one left out, one open: the strip says today, the ring counts, the list says which', async () => {
  read = () => week([{ ...PUSH, state: 'left_out', can_change: false }, TUE, THU]);
  await render(app({ clientId: 'c1', clientName: 'Jordan Reyes' }));
  await titled('Tuesday has 2 workouts.');
  const labels = screen.getAllByRole('button').map((b) => b.props.accessibilityLabel);
  expect(labels).toEqual(['Back', 'Previous week', 'Next week', 'Monday 12, rest day', 'Tuesday 13, today, 2 workouts', 'Wednesday 14, rest day', 'Thursday 15, planned, Lower body', 'Friday 16, rest day', 'Saturday 17, rest day', 'Sunday 18, rest day', 'Push day, 3 exercises, left out', 'Full body A, 3 exercises']);
  await tap('Full body A, 3 exercises');
  await titled('Full body A');
  await more();
  expect(screen.getAllByRole('button').map((b) => b.props.accessibilityLabel).slice(10)).toEqual([
    'Sunday 18, rest day', 'Also on this day: Push day, left out', 'Back squat, 3 sets of 11, 185 pounds, rest 2 minutes. Changed, was 3 sets of 10', 'Pull-up, 3 sets of 10, rest 2 minutes', 'Push-up, 3 sets of 10, rest 2 minutes', 'Add exercise', 'Send to Jordan']);
  await send();
  expect([sent()[0].url, there('Changed for Jordan'), there(', left out') + there(/left out$/)]).toEqual(['/coach/clients/c1/plan-days/tue', 1, 1]);
});

const plainOf = (p: Part | string): Part | string => (typeof p === 'string' ? p : { type: p.type, props: { ...p.props }, children: (p.children ?? []).map(plainOf) });
const wordsIn = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(wordsIn).join(''));
/** Every text and every button of the page stays inside the window's sides, every button is 44 high, no word is wider than its text. */
const look = (what: string) => {
  const bad: unknown[] = [];
  for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844]]) for (const fontScale of [1, 1.3, 2]) {
    const all = onPhone([screen.getByTestId('plan-day') as unknown as Part], { width, height: height - 84, fontScale });
    for (const p of all) {
      const props = p.part.props as { accessibilityRole?: string; accessibilityLabel?: string; style?: object };
      if (props.accessibilityRole === 'button' && (p.height < 44 || p.x < 0 || p.x + p.width > width + 0.5)) bad.push({ what, width, fontScale, button: props.accessibilityLabel, at: [p.x, p.y, p.width, p.height] });
      if (p.part.type !== 'Text' || !/\w/.test(wordsIn(p.part))) continue;
      if (p.x < 0 || p.x + p.width > width + 0.5) bad.push({ what, width, fontScale, text: wordsIn(p.part), at: [p.x, p.width] });
      const family = (StyleSheet.flatten(props.style) as { fontFamily?: string } | undefined)?.fontFamily ?? '';
      const style = [props.style, /^Inter/.test(family) && { fontFamily: 'Inter_600SemiBold' }, { alignSelf: 'flex-start' }];
      const words = wordsIn(p.part).split(/\s+/).filter((w) => /\w/.test(w));
      const alone = onPhone(words.map((w) => ({ ...p.part, props: { ...p.part.props, style }, children: [w] })), { width: 5_000, height, fontScale }).slice(1);
      for (const w of alone) if (w.width > p.width + 0.5) bad.push({ what, width, fontScale, word: wordsIn(w.part), needs: w.width, has: p.width });
    }
  }
  return bad;
};
it('L10 every state of the day on four phones with three sizes of text: inside the sides, 44 high, no word broken', async () => {
  const LONG = { ...PUSH, name: 'Upper body strength and conditioning', state: 'done' as const, can_change: false };
  read = () => week([LONG, TUE, THU]);
  await render(app({ clientId: 'c1', clientName: 'Christopher Reyes' }));
  await titled('Tuesday has 2 workouts.');
  const bad = look('list');
  await tap('Full body A, 3 exercises');
  await titled('Full body A');
  bad.push(...look('one of two'));
  await more();
  bad.push(...look('unsent'));
  put.mockRejectedValueOnce(LOST);
  await send();
  bad.push(...look('lost'));
  await send();
  bad.push(...look('sent'));
  expect(bad).toEqual([]);
}, 300_000);
