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

const REST = 'Rest day';
const NEXT_WEEK = '2026-10-19';

describe('LS: the workout moved, or is gone, while the coach typed', () => {
  it('A1 the answer: moved to a week that was seen a moment ago: never a rest day under "Changed for Jordan"', async () => {
    read = (_c, w) => (w === NEXT_WEEK ? week([], { week_start: w }) : week([TUE, THU]));
    await show();
    await tap('Next week');
    await titled(REST);
    await tap('Previous week');
    await titled('Full body A');
    await more();
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
    read = () => new Promise(() => undefined); // the new week is on its way
    put.mockResolvedValue(answer({ ...SAVED, day: '2026-10-20' }));
    await send();
    await tick();
    expect(there(REST)).toBe(0);
  });
  it.each([
    ['day_done', { state: 'done', can_change: false }], ['day_left_out', { state: 'left_out', can_change: false }], ['day_changed', { version: 'v9' }],
  ] as const)('A3 the refusal %s: the client had moved it to Wednesday: the page shows that workout, not a rest day', async (code, now) => {
    await show({ day: '2026-10-13' });
    await more();
    put.mockRejectedValue(refusal(409, code));
    read = () => week([{ ...TUE, ...now, day: '2026-10-14' } as PlanDay, THU]);
    await send();
    expect([there(REST), screen.getByTestId('plan-day-title').props.children]).toEqual([0, 'Full body A']);
  });
  it.each([
    ['gone (404)', refusal(404, 'x'), null], ['done on another day', refusal(409, 'day_done'), { ...TUE, state: 'done', can_change: false, day: '2026-10-14' }],
  ] as const)('A4 %s with a second workout on the day: the line does not stand over the other workout as if it were that one', async (_n, error, now) => {
    read = () => week([TUE, PUSH, THU]);
    await show({ workoutId: 'tue' });
    await more();
    put.mockRejectedValue(error);
    read = () => week([...(now ? [now as PlanDay] : []), PUSH, THU]);
    await send();
    expect([screen.getByTestId('plan-day-title').props.children, !!card()]).not.toEqual(['Push day', true]);
  });
});

describe('LS: a lost answer', () => {
  it('A2 saved, the answer lost, finished by the client, sent again: the page does not say that Jordan will see the change', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    await send();
    // The server knows the key and gives the day as it is now: finished, in the version the client had begun.
    put.mockResolvedValue(answer({ ...TUE, version: 'v3', state: 'done', can_change: false, kept_earlier: true }));
    await send();
    expect(sent()[1].key).toBe(sent()[0].key);
    expect([there('Done.'), there(/sees the change the next time/)]).toEqual([1, 0]);
  });
  it('A7 lost, the week is read again with the change in it, sent again: the same request, and the page goes on from the answer', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    await send();
    read = () => week([SAVED, THU]);
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
    await tick();
    expect([kept()?.days[0].version, !!button()]).toEqual(['v2', true]);
    put.mockResolvedValue(answer());
    await send();
    expect([sent()[1], button(), card()?.props.testID, there('3 \u00d7 11')]).toEqual([sent()[0], null, 'plan-send-card', 1]);
  });
  it('A8 lost, taken back with the arrow: what the page then says (measured)', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    read = () => week([SAVED, THU]); // the server has it
    await send();
    await tap('Undo last change');
    await tick();
    // eslint-disable-next-line no-console
    console.log('LS-A8', JSON.stringify({ ten: there('3 \u00d7 10'), eleven: there('3 \u00d7 11'), card: !!card(), button: !!button(), reads: get.mock.calls.length }));
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
    await tick();
    expect(there('3 \u00d7 11')).toBe(1); // the next opening of the app shows it
  });
});

describe('LS: what stands on the page', () => {
  it('A5 set back by hand, nothing to send: a newer read shows (the client has finished it)', async () => {
    await show();
    await more();
    await tap(SQUAT);
    await tap('Decrease reps');
    await fireEvent.press(screen.getByTestId('plan-exercise-done'));
    expect([card(), button()]).toEqual([null, null]);
    read = () => week([{ ...TUE, version: 'v3', state: 'done', can_change: false }, THU]);
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
    await tick();
    expect(kept()?.days[0].state).toBe('done');
    expect(screen.queryByTestId('plan-day-card')).toBeTruthy();
  });
  it('A6 an arrow tapped twice in one moment with an unsent change asks once', async () => {
    await show();
    await more();
    const { onClick } = screen.getByLabelText('Next week').props;
    await act(async () => { onClick({ stopPropagation: () => undefined }); onClick({ stopPropagation: () => undefined }); });
    expect(asked()).toHaveBeenCalledTimes(1);
  });
  it('A9 a day with five workouts, each its own ending; one is sent and stays open', async () => {
    const five = [TUE, { ...PUSH, state: 'done', can_change: false }, { ...PUSH, id: 'x3', name: 'Mobility', state: 'left_out', can_change: false }, { ...PUSH, id: 'x4', name: 'Core' }, { ...PUSH, id: 'x5', name: 'Row' }] as PlanDay[];
    read = () => week(five);
    await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', day: '2026-10-13' }));
    await titled('Tuesday has 5 workouts.');
    for (const l of ['Full body A, 3 exercises', 'Push day, 3 exercises, done', 'Mobility, 3 exercises, left out', 'Core, 3 exercises', 'Row, 3 exercises']) expect(screen.getByLabelText(l)).toBeTruthy();
    await tap('Full body A, 3 exercises');
    await more();
    await send();
    await titled('Full body A');
    for (const l of ['Push day, done', 'Mobility, left out', 'Core', 'Row']) expect(screen.getByLabelText(`Also on this day: ${l}`)).toBeTruthy();
    expect([there('3 \u00d7 11'), sent().length, sent()[0].url]).toEqual([1, 1, '/coach/clients/c1/plan-days/tue']);
    expect(kept()?.days.map((d) => d.id)).toEqual(five.map((d) => d.id));
  });
  it('A11 steps back across count, order, one added and one taken out, down to the day as it was', async () => {
    await show();
    await more();
    await tap(SQUAT); await tap('Move down'); await fireEvent.press(screen.getByTestId('plan-exercise-done'));
    await tap('Add exercise');
    await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'glute');
    for (let i = 0; i < 2; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    await fireEvent.press(screen.getByText('Glute Bridge'));
    await tap(/^Push-up, 3/); await fireEvent.press(screen.getByText('Remove from this day'));
    const steps: number[] = [];
    while (arrow()) { await tap('Undo last change'); steps.push(there('3 \u00d7 10')); }
    expect([steps.length, button(), card(), there('3 \u00d7 10'), there('Glute bridge')]).toEqual([4, null, null, 3, 0]);
    await tap('Thursday 15, planned, Lower body');
    expect(asked()).not.toHaveBeenCalled();
  });
  it('A13 an arrow tapped twice while the first week is still read: the late answer lands nowhere', async () => {
    const first = later(); const third = later();
    read = (_c, w) => (w === '2026-10-26' ? third.p : first.p);
    await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', day: '2026-10-13' }));
    const { onClick } = screen.getByLabelText('Next week').props;
    await act(async () => { onClick({ stopPropagation: () => undefined }); onClick({ stopPropagation: () => undefined }); });
    await first.come(week([TUE]));
    await tick();
    expect([screen.queryByTestId('plan-day-title'), there(/Oct 26 to Nov 1/)]).toEqual([null, 0]);
    await third.come(week([{ ...TUE, id: 'w3', day: '2026-10-27', name: 'Third' }], { week_start: '2026-10-26' }));
    await titled('Third');
    expect(there(/Oct 26 to Nov 1/)).toBe(1);
  });
  it('A16 two phones: the change of the other one stands, then this one goes out on it', async () => {
    await show();
    await more();
    put.mockRejectedValueOnce(refusal(409, 'day_changed'));
    read = () => week([{ ...SAVED, version: 'v7' }, THU]);
    await send();
    expect([there('3 \u00d7 11'), button()]).toEqual([1, null]);
    await more();
    put.mockResolvedValue(answer({ ...SAVED, version: 'v8' }));
    await send();
    expect(sent()[1].body.version).toBe('v7');
  });
  it('A17 a read that refuses the client while the change is on its way: nothing of the day comes back but the page of a refused read', async () => {
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    await send();
    read = () => { throw refusal(403); };
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
    await tick();
    expect([there('The plan did not load.'), there('3 \u00d7 11')]).toEqual([1, 0]);
    await it.fail(refusal(403));
    await tick();
    // eslint-disable-next-line no-console
    console.log('LS-A17', JSON.stringify({ failed: there('The plan did not load.'), line: there(/That did not save/), spoken: spoken() }));
    expect([there('The plan did not load.'), there(/That did not save/), button()]).toEqual([1, 0, null]);
  });
});

describe('LS: the phone\'s own layout, every card and line', () => {
  it.each([['Jordan Reyes'], ['Christopher Reyes'], ['Maximilian'.repeat(6)]])('no text leaves its row and every button is 44 high: %s', async (clientName) => {
    const long = { ...TUE, name: 'Upper body strength and conditioning with accessories', exercises: [row(1, 'squat', { weight_lbs: 1862.5, notes: 'slow on the way down', was: { sets: 5, reps_or_duration_seconds: 100, weight_lbs: 1200 } }), ...TUE.exercises.slice(1)] };
    read = () => week([long, PUSH, THU]);
    put.mockResolvedValue(answer({ ...long, version: 'v2' }));
    await render(app({ clientId: 'c1', clientName, workoutId: 'tue' }));
    await titled(long.name);
    const bad: unknown[] = [];
    const measure = (state: string) => {
      for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844]]) for (const fontScale of [1, 1.3, 2]) {
        const all = onPhone([screen.getByTestId('plan-day') as unknown as Part], { width, height: height - 84, fontScale });
        for (const p of all) {
          if (p.part.props.accessibilityRole === 'button' && p.height < 43.9) bad.push({ state, width, fontScale, low: p.part.props.accessibilityLabel, h: p.height });
          if (p.part.type === 'Text' && (p.x < -0.5 || p.x + p.width > width + 0.5)) bad.push({ state, width, fontScale, out: textOf(p.part).slice(0, 40), x: p.x, w: p.width });
        }
      }
    };
    measure('read');
    await tap(/^Back squat, /); await tap('Increase reps'); await fireEvent.press(screen.getByTestId('plan-exercise-done'));
    measure('unsent');
    put.mockRejectedValueOnce(LOST);
    await send(); measure('lost');
    await send(); measure('sent');
    expect(bad.slice(0, 12)).toEqual([]);
  }, 120_000);
});
const textOf = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(textOf).join(''));
