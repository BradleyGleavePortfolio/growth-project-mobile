/**
 * PLAN-DAY-SEND-M: a coach changes one day of one client and sends it. The real page, exercise page, search sheet, draft
 * and navigator run here; only the server, the names of the exercises and the signed-in coach are made up.
 */
jest.mock('../../ClientDetailScreen', () => jest.requireActual('../../ClientDetailScreen.before'));
jest.mock('../../client-detail/useThisWeek', () => jest.requireActual('../../client-detail/useThisWeek.before'));
jest.mock('../../client-detail/StyleCFile', () => jest.requireActual('../../client-detail/StyleCFile.before'));
jest.mock('../../client-detail/ClientPlanNow', () => jest.requireActual('../../client-detail/ClientPlanNow.before'));
jest.mock('../../client-detail/thisWeek', () => jest.requireActual('../../client-detail/thisWeek.before'));
jest.mock('../ClientPlanScreen', () => jest.requireActual('../ClientPlanScreen.before'));
jest.mock('../planWeek', () => jest.requireActual('../planWeek.before'));
jest.mock('../planSend', () => jest.requireActual('../planSend.before'));
jest.mock('../PlanExercisePage', () => jest.requireActual('../PlanExercisePage.before'));
jest.mock('../../programs/ProgramUi', () => jest.requireActual('../../programs/ProgramUi.before'));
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
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => mockCoach, onUserCacheChange: () => () => undefined }));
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

describe('changing', () => {
  it.each([
    ['the server cannot save', () => week([{ ...TUE, version: 'v1' }], { can: [] })], ['the day cannot be changed', () => week([{ ...TUE, can_change: false }])],
    ['it is done', () => week([{ ...TUE, state: 'done', can_change: false }])],
  ])('nothing to tap when %s', async (_, server) => {
    read = server;
    await show({ day: '2026-10-13' });
    expect(screen.getByLabelText(SQUAT).props.accessibilityRole).toBeUndefined();
    expect([there('Add exercise'), button(), card(), arrow()]).toEqual([0, null, null, null]);
  });
  it('each exercise is a button of its own, 44 high at least; its page has the letter it stands under, also when it moves', async () => {
    await show();
    const lines = ['Back squat, 3 sets of 10, 185 pounds, rest 2 minutes', 'Pull-up, 3 sets of 10, rest 2 minutes', 'Push-up, 3 sets of 10, rest 2 minutes'].map((l) => screen.getByLabelText(l));
    for (const l of lines) expect([l.props.accessibilityRole, StyleSheet.flatten(l.props.style).minHeight]).toEqual(['button', 44]);
    await tap(/^Push-up, 3/);
    expect(screen.getByTestId('plan-exercise-sees').props.accessibilityLabel).toMatch(/^Jordan sees, B, Push-up/);
    await fireEvent.press(screen.getByTestId('plan-exercise-done'));
    await tap(SQUAT);
    expect(screen.getByTestId('plan-exercise-sees').props.accessibilityLabel).toMatch(/^Jordan sees, A, Back squat/);
    await tap('Move down');
    expect(screen.getByTestId('plan-exercise-sees').props.accessibilityLabel).toMatch(/^Jordan sees, B, Back squat/);
    await tap('Increase reps');
    expect(there('Changed by Sam \u00b7 was 3 \u00d7 10')).toBe(1); // the client will read the coach's own name
  });
  it('a change shows the card and the button, the list stays the very same one, and the arrow takes back one visit a tap', async () => {
    await show();
    const list = screen.getByTestId('plan-day-scroll');
    expect([card(), button(), arrow()]).toEqual([null, null, null]);
    await more(3);
    expect(card()).toHaveTextContent('Jordan gets this when you tap Send.');
    expect(button()).toHaveTextContent('Send to Jordan');
    expect(screen.getByLabelText('Back squat, 3 sets of 13, 185 pounds, rest 2 minutes. Changed, was 3 sets of 10')).toBeTruthy();
    await more();
    expect([there('3 \u00d7 14'), screen.getByTestId('plan-day-scroll') === list]).toEqual([1, true]);
    await tap('Undo last change');
    expect([there('3 \u00d7 13'), !!button()]).toEqual([1, true]);
    await tap('Undo last change');
    expect([there('3 \u00d7 10'), card(), button(), arrow()]).toEqual([3, null, null, null]);
  });
  it('set back by hand there is nothing to send, and the steps can still be taken back', async () => {
    await show();
    await more();
    await tap(SQUAT);
    await tap('Decrease reps');
    await fireEvent.press(screen.getByTestId('plan-exercise-done'));
    await tap('Tuesday 13, today, Full body A'); // the day that is open: nothing is left
    expect([card(), button(), !!arrow()]).toEqual([null, null, true]);
    await tap('Undo last change');
    expect([there('3 \u00d7 11'), !!button()]).toEqual([1, true]);
  });
  it('ten visits are ten steps back, one a tap; then a new change is the only one that is sent', async () => {
    await show();
    for (let i = 0; i < 10; i += 1) await more();
    expect(there('3 \u00d7 20')).toBe(1);
    for (let i = 0; i < 10; i += 1) await tap('Undo last change');
    expect([there('3 \u00d7 10'), button(), arrow()]).toEqual([3, null, null]);
    await more();
    await send();
    expect(sent().map((s) => s.body)).toEqual([saveBody(changeRow(openDraft(TUE), 'read-1-0', { reps_or_duration_seconds: 11 }))]);
  });
  it('an exercise is added at the end and brought into view; a full day has no row for it', async () => {
    await show();
    await tap('Add exercise');
    await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'glute');
    for (let i = 0; i < 2; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    const toEnd = scrolls[1].mock.calls.length;
    await fireEvent.press(screen.getByText('Glute Bridge'));
    expect(screen.getByTestId('plan-block-C')).toHaveTextContent('CGlute bridge3 \u00d7 10 \u00b7 rest 1:00Added for Jordan');
    expect([scrolls[1].mock.calls.length - toEnd, screen.queryByLabelText('Search exercise catalog')]).toEqual([1, null]);
    await cleanup();
    client.clear();
    read = () => week([{ ...TUE, exercises: Array.from({ length: 200 }, (_, i) => row(i + 1, 'squat')) }]);
    await show();
    expect(there('Add exercise')).toBe(0);
  });
  it('without a name every sentence says your client', async () => {
    await show({ clientName: 'jordan@example.com' });
    await more();
    expect(card()).toHaveTextContent('Your client gets this when you tap Send.');
    expect(button()).toHaveTextContent('Send to your client');
    await send();
    expect(card()).toHaveTextContent(/^Changed for your clientYour client sees the change the next time this workout opens\. Done days and a workout in progress stay as they were\.Message your client[\ue000-\uf8ff]$/);
  });
});

describe('sending', () => {
  it('two taps in one moment are one request with just the change; while it runs nothing moves', async () => {
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    const squat = screen.getByLabelText(SQUAT).props.onClick;
    await fast(2, () => squat({ stopPropagation: () => undefined }));
    expect(screen.queryByTestId('plan-exercise-page')).toBeNull();
    const { body, url, key } = sent()[0];
    expect([put.mock.calls.length, url, body]).toEqual([1, '/coach/clients/c1/plan-days/tue', saveBody(changeRow(openDraft(TUE), 'read-1-0', { reps_or_duration_seconds: 11 }))]);
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    expect(button()?.props.accessibilityState).toEqual({ disabled: true, busy: true });
    for (const label of [SQUAT, 'Add exercise', 'Undo last change']) expect(screen.getByLabelText(label).props.accessibilityState.disabled).toBe(true);
    for (const label of ['Add exercise', 'Undo last change']) expect(StyleSheet.flatten(screen.getByLabelText(label).props.style).opacity).toBe(0.38); // and they look it
    for (const label of [SQUAT, 'Add exercise', 'Undo last change', 'Back']) await tap(label);
    await tap('Thursday 15, planned, Lower body');
    await tap('Next week');
    await act(async () => nav.dispatch(StackActions.popToTop()));
    expect([screen.queryByTestId('plan-exercise-page'), there('Full body A'), there('3 \u00d7 11'), there('Elsewhere'), asked().mock.calls.length]).toEqual([null, 1, 1, 0, 0]);
    await act(async () => { await jest.advanceTimersByTimeAsync(29_000); });
    await it.come(answer());
    expect([button(), card()?.props.testID, put.mock.calls.length]).toEqual([null, 'plan-send-card', 1]);
  });
  it('the answer is the day from now on, here only: the card, a tap in the hand, the top of the page; then all of it starts anew', async () => {
    const other = { ...week([TUE]), days: [TUE] };
    client.setQueryData(['coach-client-plan', 'c2', '2026-10-12'], other);
    await show();
    await more();
    scrolls[0].mockClear();
    await send();
    expect(card()).toHaveTextContent(/^Changed for JordanJordan sees the change the next time this workout opens\. Done days and a workout in progress stay as they were\.Message Jordan[\ue000-\uf8ff]$/); // the last letter is the arrow, from the font of the icons
    expect([HapticService.success, scrolls[0]].map((f) => (f as jest.Mock).mock.calls.length)).toEqual([1, 1]);
    expect(scrolls[0]).toHaveBeenLastCalledWith({ y: 0, animated: false });
    expect([button(), arrow(), spoken().join(' ')]).toEqual([null, null, expect.stringMatching(/^Changed for Jordan\. Jordan sees/)]);
    expect(there('Changed for Jordan \u00b7 was 3 \u00d7 10')).toBe(1);
    expect([kept()?.days, client.getQueryData(['coach-client-plan', 'c2', '2026-10-12'])]).toEqual([[SAVED, THU], other]);
    await tap('Message Jordan');
    expect(mockChat).toHaveBeenCalledWith('c1', 'Jordan Reyes');
    await more();
    expect(card()).toHaveTextContent('Jordan gets this when you tap Send.');
    await send();
    expect(sent()[1].body.version).toBe('v2');
    await tap('Thursday 15, planned, Lower body');
    expect(card()).toBeNull();
  });
  it('the card of a sent change does not come along to another week', async () => {
    read = (_c, w) => (w === '2026-10-19' ? week([], { week_start: w }) : week([TUE]));
    await show();
    await more();
    await send();
    expect(card()).toBeTruthy();
    await tap('Next week');
    await titled('Rest day');
    expect(card()).toBeNull();
  });
  it('an answer that changed nothing gives the day as it came, without the card', async () => {
    put.mockResolvedValue(answer(SAVED, []));
    await show();
    await more();
    await send();
    expect([card(), button(), there('3 \u00d7 11'), (HapticService.success as jest.Mock).mock.calls.length]).toEqual([null, null, 1, 0]);
  });
  it('a read from before the save cannot bring the old day back, and a day the client has moved is followed', async () => {
    await show();
    await more();
    const old = later();
    read = () => old.p;
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
    put.mockResolvedValue(answer({ ...SAVED, day: '2026-10-16' }));
    await send();
    await old.come(week([TUE, THU]));
    await tick();
    expect([there('Fri, Oct 16'), there('3 \u00d7 11'), card()?.props.testID]).toEqual([1, 1, 'plan-send-card']);
  });
  it('refused while an older read is on its way: the day shown is the one read after the refusal, and the same change is then a new request', async () => {
    await show();
    await more();
    const old = later();
    read = () => old.p;
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
    put.mockRejectedValue(refusal(409, 'day_changed'));
    read = () => week([{ ...TUE, name: 'Read after' }, THU]); // changed there and set back: the version is the first one again
    await send();
    await old.come(week([{ ...TUE, name: 'Read before' }, THU]));
    await tick();
    await titled('Read after');
    await more();
    await send();
    const [first, again] = sent();
    expect([again.body, again.key === first.key]).toEqual([first.body, false]);
  });
  it('an answer without its day is no answer; one that leaves out what is empty is a day', async () => {
    await show();
    await more();
    for (const day of [undefined, { id: 'tue' }]) {
      put.mockResolvedValue({ data: { changed: ['tue'], day } });
      await send();
      expect([there('That did not save. Check your connection, then try again.'), !!button()]).toEqual([1, true]);
    }
    const { program: _p, removed: _r, ...bare } = SAVED;
    put.mockResolvedValue({ data: { day: bare, changed: ['tue'] } });
    await send();
    expect([new Set(sent().map((s) => s.key)).size, card()?.props.testID, there('3 \u00d7 11'), kept()?.days[0]]).toEqual([1, 'plan-send-card', 1, { ...bare, program: null, removed: [] }]);
  });
  it('no answer: the change and the button stay, nothing goes by itself, and the same request goes again under its key; one more change has its own', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    await send();
    const line = 'That did not save. Check your connection, then try again.';
    expect([card()?.props.testID, there(line), there('3 \u00d7 11'), spoken()]).toEqual(['plan-send-card', 1, 1, [line]]);
    await act(async () => { await jest.advanceTimersByTimeAsync(120_000); foreground.forEach((f) => f('active')); });
    expect(put).toHaveBeenCalledTimes(1);
    await send();
    await more();
    expect(card()).toHaveTextContent('Jordan gets this when you tap Send.');
    put.mockResolvedValue(answer());
    await send();
    const [first, again, next] = sent();
    expect([again, next.key === first.key, next.body.version]).toEqual([first, false, 'v1']);
    // The day is set back in a later save, so the words of a request can come again: it must not get its first answer.
    put.mockResolvedValueOnce(answer({ ...TUE }));
    await more();
    await send();
    await more();
    await send();
    expect([sent()[4].body, sent()[4].key === first.key]).toEqual([first.body, false]);
  });
  it.each([
    [409, 'day_changed', 'This day was changed somewhere else a moment ago. Here it is now. Make your change again.'],
    [409, 'day_done', 'Jordan has finished this workout, so it stays as it was.'], [409, 'day_left_out', 'Jordan left this day out.'],
    [404, 'not_found', "Full body A is no longer on Jordan's plan."],
  ])('%i %s: the week is read again and says why, the change is gone', async (status, code, line) => {
    put.mockRejectedValue(refusal(status, code));
    await show({ day: '2026-10-13' });
    await more();
    const now = { ...TUE, version: 'v9', exercises: [row(7, 'bench', { sets: 5 })] };
    let stored: unknown;
    read = () => { stored = client.getQueryCache().find({ queryKey: ['coach-client-plan', 'c1', '2026-10-12'] })?.meta?.persist; return week(status === 404 ? [THU] : [now, THU]); };
    get.mockClear();
    await send();
    expect([there(line), spoken(), get.mock.calls.length, there('3 \u00d7 11'), button(), arrow()]).toEqual([1, [line], 1, 0, null, null]);
    expect(there('Bench press')).toBe(status === 404 ? 0 : 1);
    expect(stored).toBe(false); // also this read is not for the phone's store
    if (status === 404) return;
    await tap(/^Bench press, 5/);
    await tap('Increase reps');
    await fireEvent.press(screen.getByTestId('plan-exercise-done'));
    expect([there(line), card()?.props.testID]).toEqual([0, 'plan-send-card']);
    await send(); // refused twice in a row
    expect([there(line), button()]).toEqual([1, null]);
    await tap('Thursday 15, planned, Lower body');
    expect(card()).toBeNull();
  });
  it.each([['Jordan Reyes', 'Jordan'], ['', 'Your client']])('left out meanwhile: the page says it once, in the card of the day; finished meanwhile says two things (%s)', async (clientName, who) => {
    const over = async (state: 'left_out' | 'done') => {
      put.mockRejectedValue(refusal(409, `day_${state}`));
      read = () => week([TUE, THU]);
      await show({ clientName });
      await more();
      read = () => week([{ ...TUE, state, can_change: false, version: 'v2' }, THU]);
      await send();
    };
    const day = () => screen.queryByTestId('plan-day-card');
    await over('left_out');
    expect([there(`${who} left this day out.`), !!card(), !!button(), spoken()]).toEqual([1, false, false, [`${who} left this day out.`]]);
    expect(day()).toHaveTextContent(`${who} left this day out.`);
    await cleanup();
    client.clear();
    nav = createNavigationContainerRef();
    await over('done');
    expect(card()).toHaveTextContent(`${who} has finished this workout, so it stays as it was.`);
    expect(day()).toHaveTextContent(`Done.${who}'s latest workouts are under Recent workouts.`);
  });
  it('a refusal whose second read fails keeps the change; one that finds the client gone says what a first read says', async () => {
    put.mockRejectedValue(refusal(409, 'day_changed'));
    await show();
    await more();
    read = () => { throw LOST; };
    await send();
    expect([there('That did not save. Check your connection, then try again.'), !!button(), there('3 \u00d7 11')]).toEqual([1, true, 1]);
    read = () => { throw refusal(403); };
    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();
    await send();
    expect(spoken()).toEqual([]);
    expect([there('The plan did not load.'), button(), there('3 \u00d7 11')]).toEqual([1, null, 0]);
    await tap('Back');
    expect([there('Elsewhere'), asked().mock.calls.length]).toEqual([1, 0]);
  });
  it('an answer that comes when another client is open, or the coach has signed out, says nothing there', async () => {
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    await send();
    read = () => week([{ ...TUE, name: 'Legs' }]);
    await act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never));
    await titled('Legs');
    await it.come(answer());
    expect([card(), there('3 \u00d7 10'), kept()?.days[0].version, kept('c2')?.days[0].version, spoken()]).toEqual([null, 3, 'v2', 'v1', []]);
  });
});

describe('leaving', () => {
  const ways: Array<[string, () => unknown, string]> = [
    ['another day', () => tap('Thursday 15, planned, Lower body'), 'Lower body'], ['an arrow', () => tap('Next week'), 'Rest day'],
    ['the other workout', () => tap('Also on this day: Push day'), 'Push day'], ['Back', () => tap('Back'), 'Elsewhere'],
    ["the tab's second tap", () => act(async () => nav.dispatch(StackActions.popToTop())), 'Elsewhere'],
  ];
  it.each(ways)('by %s asks once while a change is unsent, and not without one', async (_, go, place) => {
    read = (_c, w) => (w === '2026-10-19' ? week([], { week_start: w }) : week([TUE, PUSH, THU]));
    await show({ workoutId: 'tue' });
    await more();
    await go();
    await choose('Keep editing');
    expect([there('3 \u00d7 11'), !!button(), there('Elsewhere')]).toEqual([1, true, 0]);
    await go();
    await choose('Discard changes');
    await waitFor(() => expect(there(place)).toBeGreaterThan(0));
    expect([button(), asked().mock.calls.length]).toEqual([null, 0]);
    await cleanup();
    client.clear();
    nav = createNavigationContainerRef();
    await show({ workoutId: 'tue' });
    await go();
    await waitFor(() => expect(there(place)).toBeGreaterThan(0));
    expect(asked()).not.toHaveBeenCalled();
  });
  it('a page that comes to the front closes what stands over the day, and the change is there on return, whatever was read meanwhile', async () => {
    await show();
    await more();
    for (const open of [SQUAT, 'Add exercise']) {
      await tap(open);
      await act(async () => nav.dispatch(StackActions.push('Chat')));
      expect([screen.queryByTestId('plan-exercise-page'), screen.queryByLabelText('Search exercise catalog')]).toEqual([null, null]);
      read = () => week([{ ...TUE, version: 'v5', name: 'Newer', exercises: [row(9, 'bench')] }]);
      await act(async () => { await jest.advanceTimersByTimeAsync(6_000); nav.goBack(); });
      await tick();
      expect([screen.queryByTestId('plan-exercise-page'), screen.queryByLabelText('Search exercise catalog')]).toEqual([null, null]);
    }
    await waitFor(() => expect(kept()?.days[0].version).toBe('v5'));
    expect([there('Full body A'), there('3 \u00d7 11'), !!button()]).toEqual([1, 1, true]);
    await send();
    expect(sent()[0].body.version).toBe('v1');
  });
  it('a read that comes while an exercise is open changes nothing under it', async () => {
    await show();
    await tap(/^Push-up, 3/);
    read = () => week([{ ...TUE, version: 'v5', exercises: [row(9, 'bench')] }]);
    await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); });
    await tick();
    expect(kept()?.days[0].version).toBe('v5');
    expect(screen.getByTestId('plan-exercise-sees').props.accessibilityLabel).toMatch(/^Jordan sees, B, Push-up/);
    await fireEvent.press(screen.getByTestId('plan-exercise-done')); // left as it was: now the newest day shows
    expect([there('Bench press'), arrow()]).toEqual([1, null]);
  });
  it('signed out, or in as somebody else: nothing of the change is left, and none of it was on the phone', async () => {
    const wrote = jest.spyOn(AsyncStorage, 'setItem');
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    await send();
    mockCoach = { id: 'kim', name: 'Kim Park' };
    await act(async () => { authEvents.emit('login'); });
    expect([button(), arrow(), there('3 \u00d7 11')]).toEqual([null, null, 0]);
    const asks = get.mock.calls.length;
    await it.fail(refusal(409, 'day_changed'));
    expect(get.mock.calls.length).toBe(asks); // nothing is read for the one before
    expect([card(), spoken(), wrote.mock.calls.length]).toEqual([null, [], 0]);
  });
});

// DECISION 8020845719 on #1176, points 1 to 7: what both readers found, before the first coach sees the page.
describe('after round 1 of the page', () => {
  const DID_NOT = 'That did not save. Check your connection, then try again.';
  const SEES = /sees the change the next time this workout opens/;
  const REST = 'Rest day';
  const title = () => screen.getByTestId('plan-day-title').props.children;
  /** The phone was put down for a moment and is taken up again. */
  const front = async () => { await act(async () => { await jest.advanceTimersByTimeAsync(6_000); foreground.forEach((f) => f('active')); }); await tick(); };
  const noteThis = async (words: string) => { await fireEvent.press(screen.getByTestId('plan-note-open')); await fireEvent.changeText(screen.getByTestId('plan-note-box'), words); await fireEvent.press(screen.getByTestId('plan-note-done')); };
  const twice = async (label: string) => { const { onClick } = screen.getByLabelText(label).props; await act(async () => { for (let i = 0; i < 2; i += 1) onClick({ stopPropagation: () => undefined }); }); };

  it.each([
    ['done', { ...TUE, version: 'v2', state: 'done', can_change: false, kept_earlier: true }, 'Jordan trained the version from before your change.'],
    ['left out', { ...SAVED, state: 'left_out', can_change: false }, 'Jordan left this day out.'],
  ] as Array<[string, PlanDay, string]>)('1: %s by the time the phone is taken up again: nothing says that the client will still see the change', async (_, now, line) => {
    await show();
    await more();
    await send();
    expect(there('Changed for Jordan')).toBe(1);
    read = () => week([now, THU]);
    await front();
    expect([there(line), there('Changed for Jordan'), there(SEES)]).toEqual([1, 0, 0]);
  });
  it('1: the answer was lost, the client finished meanwhile, and the same tap again is answered: nothing is said or felt that is not so', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    await send();
    (AccessibilityInfo.announceForAccessibility as jest.Mock).mockClear();
    put.mockResolvedValue(answer({ ...TUE, version: 'v3', state: 'done', can_change: false, kept_earlier: true }));
    await send();
    expect([sent()[1].key === sent()[0].key, there('Done.'), there(SEES), spoken(), (HapticService.success as jest.Mock).mock.calls.length]).toEqual([true, 1, 0, [], 0]);
  });
  it.each([
    ['taken back', () => tap('Undo last change')],
    ['discarded for another day, and back', async () => { await tap('Thursday 15, planned, Lower body'); await choose('Discard changes'); await titled('Lower body'); await tap('Tuesday 13, today, Full body A'); }],
  ])('2: no answer, but the server has the change: the week is read behind the page, and once more when it is %s', async (_, back) => {
    put.mockImplementation(async () => { read = () => week([SAVED, THU]); throw LOST; });
    await show();
    await more();
    await send();
    await tick();
    expect([there(DID_NOT), !!button(), kept()?.days[0].version, get.mock.calls.length]).toEqual([1, true, 'v2', 2]);
    await back();
    await titled('Full body A');
    await tick();
    expect([there('Changed for Jordan \u00b7 was 3 \u00d7 10'), button(), get.mock.calls.length]).toEqual([1, null, 3]);
    await front();
    await tap('Thursday 15, planned, Lower body');
    expect(get.mock.calls.length).toBe(4); // the phone taken up again; nothing is asked a second time for the lost one
  });
  it.each([
    ['day_done', { state: 'done', can_change: false }], ['day_left_out', { state: 'left_out', can_change: false }], ['day_changed', { version: 'v9' }],
  ] as const)('3: %s, and the client had moved it to Wednesday: the page goes there with it', async (code, now) => {
    await show({ day: '2026-10-13' });
    await more();
    put.mockRejectedValue(refusal(409, code));
    read = () => week([{ ...TUE, ...now, day: '2026-10-14' } as PlanDay, THU]);
    await send();
    expect([there(REST), title(), there('Wed, Oct 14')]).toEqual([0, 'Full body A', 1]);
  });
  it('3: moved into next week meanwhile: that week is read, whatever was kept of it', async () => {
    read = (_c, w) => (w === '2026-10-19' ? week([], { week_start: w }) : week([TUE, THU]));
    await show();
    await tap('Next week');
    await titled(REST);
    await tap('Previous week');
    await titled('Full body A');
    await more();
    put.mockRejectedValue(refusal(409, 'day_changed'));
    const MOVED = { ...TUE, version: 'v9', day: '2026-10-20' };
    read = (_c, w) => (w === '2026-10-19' ? week([MOVED], { week_start: w }) : week([THU], { ahead: [{ id: 'tue', day: MOVED.day, program_id: null, program_day: null, keys: [] }] }));
    await send();
    await titled('Full body A');
    expect([there(REST), there('Tue, Oct 20'), there(/^This day was changed somewhere else/)]).toEqual([0, 1, 1]);
  });
  it('3: gone, with a second workout on the day: the line names the one that is gone', async () => {
    read = () => week([{ ...TUE, name: 'Week 3 \u00b7 Foundations \u00b7 Full body A', program: { id: 'p1', name: 'Foundations', week: 3, weeks: 6 } }, PUSH, THU]);
    put.mockRejectedValue(refusal(404));
    await show({ workoutId: 'tue' });
    await more();
    read = () => week([PUSH, THU]);
    await send();
    expect([title(), there("Full body A is no longer on Jordan's plan.")]).toEqual(['Push day', 1]);
  });
  it('4: not the coach\'s client any more when Send is tapped: the page of a refused read, and not a word about the connection', async () => {
    put.mockRejectedValue(refusal(403));
    await show();
    await more();
    read = () => { throw refusal(403); };
    await send();
    expect([there(DID_NOT), there('The plan did not load.'), button(), spoken()]).toEqual([0, 1, null, []]);
  });
  it.each([['refused', refusal(403)], ['lost', LOST]])('4: a read finds that out while the change is on its way, which then is %s: nothing is said, aloud neither', async (_, error) => {
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    await send();
    read = () => { throw refusal(403); };
    await front();
    await it.fail(error);
    await tick();
    expect([there('The plan did not load.'), there(DID_NOT), button(), spoken()]).toEqual([1, 0, null, []]);
  });
  it('5: the answer names a day of a week that was seen a moment ago: no rest day under "Changed for Jordan"', async () => {
    read = (_c, w) => (w === '2026-10-19' ? week([], { week_start: w }) : week([TUE, THU]));
    await show();
    await tap('Next week');
    await titled(REST);
    await tap('Previous week');
    await titled('Full body A');
    await more();
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
    read = () => new Promise(() => undefined); // that week is on its way
    put.mockResolvedValue(answer({ ...SAVED, day: '2026-10-20' }));
    await send();
    await tick();
    expect([there(REST), !!screen.getByLabelText('Loading')]).toEqual([0, true]);
  });
  it('6: set back by hand there is nothing to send, and a newer read shows: the client has finished it', async () => {
    await show();
    await more();
    await tap(SQUAT);
    await tap('Decrease reps');
    await fireEvent.press(screen.getByTestId('plan-exercise-done'));
    expect([card(), button(), !!arrow()]).toEqual([null, null, true]); // both steps can still be taken back
    read = () => week([{ ...TUE, version: 'v3', state: 'done', can_change: false }, THU]);
    await front();
    expect([!!screen.queryByTestId('plan-day-card'), there('Done.'), arrow()]).toEqual([true, 1, null]);
  });
  it.each(['Back', 'Next week', 'Thursday 15, planned, Lower body'])('7: %s tapped twice in one moment asks once, and leaves one page; asked and kept, the next tap asks again', async (label) => {
    await show();
    await act(async () => nav.dispatch(StackActions.replace('Chat'))); // two pages lie under this one
    await act(async () => nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes' })));
    await titled('Full body A');
    await more();
    for (let i = 0; i < 2; i += 1) { await tap(label); await choose('Keep editing'); }
    asked().mockClear();
    await twice(label);
    expect(asked()).toHaveBeenCalledTimes(1);
    await choose('Discard changes');
    await tick();
    expect([nav.getRootState().routes.length, button()]).toEqual([label === 'Back' ? 2 : 3, null]);
  });
  it('7: the second read after a refusal is on its way when somebody else signs in: nothing is said there', async () => {
    await show();
    await noteThis('Go slow.');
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
  it('7: a second workout comes to the day while the first is changed: the step back leaves the first one open', async () => {
    await show();
    await more();
    read = () => week([TUE, PUSH, THU]);
    await front();
    await tap('Undo last change');
    expect(title()).toBe('Full body A');
  });
});

/** The same page with every text whole, none cut after its lines. */
const uncut = (p: Part | string): Part | string => (typeof p === 'string' ? p
  : { type: p.type, props: { ...p.props, numberOfLines: undefined }, children: (p.children ?? []).map(uncut) });
const textOf = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(textOf).join(''));
it.each([
  ['Jordan Reyes', 170], ['Christopher Reyes', 110], ['Jordan Alexandria Montgomery-Featherstonehaugh of Northampton', 110],
  ['Maximilian'.repeat(6), 0], // one word of 60 letters: the button cuts it after two lines, and little of the day is left on the smallest phone
])('on every phone and with every size of text the button stands whole over the tabs: %s', async (clientName, least) => {
  await show({ clientName });
  await more();
  for (const [width, height] of [[320, 568], [360, 640], [375, 667], [390, 844]]) for (const fontScale of [1, 1.3, 2]) {
    const room = height - 84; // the tabs stand under the page
    const page = screen.getByTestId('plan-day') as unknown as Part;
    const lay = (whole: boolean) => {
      const all = onPhone([(whole ? uncut(page) : page) as Part], { width, height: room, fontScale });
      const [top, list, foot] = ['plan-top', 'plan-day-scroll', 'plan-send'].map((id) => all.find((p) => p.part.props.testID === id)!);
      return { top, list, foot, words: all.slice(all.indexOf(foot)).find((p) => p.part.type === 'Text')! };
    };
    const { top, list, foot, words } = lay(false);
    expect([foot.y + foot.height <= room - 8, foot.height >= 54, foot.y >= list.y + list.height, list.y >= top.y + top.height, list.height > least]).toEqual([true, true, true, true, true]);
    expect([words.y >= foot.y, words.y + words.height <= foot.y + foot.height, words.x >= foot.x, words.x + words.width <= foot.x + foot.width]).toEqual([true, true, true, true]);
    const { lineHeight = 0 } = StyleSheet.flatten(words.part.props.style as object) as { lineHeight?: number };
    if (least) expect(lay(true).words.height).toBeLessThanOrEqual(2 * lineHeight * Math.min(fontScale, 1.6) + 1); // the two lines the button shows
  }
}, 120_000);

describe('the note', () => {
  const link = () => screen.queryByTestId('plan-note-open');
  const page = () => screen.queryByTestId('plan-note-page');
  const write = (words: string) => fireEvent.changeText(screen.getByTestId('plan-note-box'), words);
  const done = () => fireEvent.press(screen.getByTestId('plan-note-done'));
  const note = async (words: string) => { await fireEvent.press(link()!); await write(words); await done(); };

  it('stands beside the name of the workout, is one step back however much was typed, and goes with Send', async () => {
    await show();
    expect([link()?.props.accessibilityRole, StyleSheet.flatten(link()?.props.style).minHeight]).toEqual(['button', 44]);
    expect(link()).toHaveTextContent('Add a note');
    await fireEvent.press(link()!);
    expect([there('Your note to Jordan'), there('Tue, Oct 13'), put.mock.calls.length]).toEqual([1, 1, 0]);
    for (const words of ['G', 'Go', 'Go slow.\nRest more. ']) await write(words);
    await done();
    expect([page(), put.mock.calls.length]).toEqual([null, 0]);
    expect(link()).toHaveTextContent('Edit note');
    expect(card()).toHaveTextContent('Jordan gets this when you tap Send.');
    await tap('Undo last change');
    expect(link()).toHaveTextContent('Add a note');
    expect([card(), button(), arrow()]).toEqual([null, null, null]);
    await note('Go slow.\nRest more. ');
    put.mockResolvedValue(answer({ ...TUE, version: 'v2', note: 'Go slow.\nRest more.' }));
    await send();
    expect(sent().map((s) => s.body)).toEqual([{ version: 'v1', note: 'Go slow.\nRest more.' }]);
    expect(card()).toHaveTextContent(/^Changed for Jordan/);
    await fireEvent.press(link()!);
    expect(screen.getByTestId('plan-note-box').props.value).toBe('Go slow.\nRest more.');
  });
  it('emptied takes the note away; opened and closed again it is no change', async () => {
    read = () => week([{ ...TUE, note: 'Go slow.' }]);
    await show();
    expect(link()).toHaveTextContent('Edit note');
    await fireEvent.press(link()!);
    await done();
    expect([card(), button(), arrow()]).toEqual([null, null, null]);
    await note('');
    expect(link()).toHaveTextContent('Add a note');
    await send();
    expect(sent()[0].body).toEqual({ version: 'v1', note: null });
  });
  it('an exercise added, one taken out and a note: three steps back, and then there is nothing to send', async () => {
    await show();
    await tap('Add exercise');
    await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'glute');
    for (let i = 0; i < 2; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(500); });
    await fireEvent.press(screen.getByText('Glute Bridge'));
    await tap(/^Push-up, 3/);
    await fireEvent.press(screen.getByText('Remove from this day'));
    await note('Go slow.');
    expect([there('Taken out: Push-up'), there('Added for Jordan')]).toEqual([1, 1]);
    await tap('Undo last change');
    expect(link()).toHaveTextContent('Add a note');
    await tap('Undo last change');
    expect([there('Taken out: Push-up'), there('Added for Jordan'), !!button()]).toEqual([0, 1, true]);
    await tap('Undo last change');
    expect([there('Added for Jordan'), card(), button(), arrow()]).toEqual([0, null, null, null]);
  });
  it('closes when another page comes to the front, and its words are still there after', async () => {
    await show();
    await fireEvent.press(link()!);
    await write('Go slow.');
    await act(async () => nav.dispatch(StackActions.push('Chat')));
    expect(page()).toBeNull();
    await act(async () => nav.goBack());
    expect([page(), !!button()]).toEqual([null, true]);
    await fireEvent.press(link()!);
    expect(screen.getByTestId('plan-note-box').props.value).toBe('Go slow.');
  });
  it('cannot be opened while a request runs, nor by a tap in the same moment', async () => {
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    const { onClick } = link()!.props;
    await fast(1, () => onClick({ stopPropagation: () => undefined }));
    expect([page(), link()?.props.accessibilityState.disabled, StyleSheet.flatten(link()?.props.style).opacity]).toEqual([null, true, 0.38]);
    await fireEvent.press(link()!);
    expect(page()).toBeNull();
    await it.come(answer());
    await fireEvent.press(link()!);
    expect(page()).toBeTruthy();
  });
  it.each([
    ['the server cannot save', () => week([TUE], { can: [] })], ['the day cannot be changed', () => week([{ ...TUE, can_change: false }])],
    ['one of two is still to be chosen', () => week([TUE, PUSH])], ['the day is a rest day', () => week([THU])],
  ])('has no button when %s', async (_, server) => {
    read = server;
    await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', day: '2026-10-13' }));
    await waitFor(() => expect(screen.getByTestId('plan-day-title')).toBeTruthy());
    expect(link()).toBeNull();
  });
  it('without a name it is a note to your client', async () => {
    await show({ clientName: '' });
    await fireEvent.press(link()!);
    expect(there('Your note to your client')).toBe(1);
  });
  // Words that may shrink never turn: a long name would be squeezed beside the button instead (the sixth trap).
  it.each([
    ['Full body A', [1, 0, 0, 1, 1, 0, 1, 1, 1], [1, 1, 1, 1, 1, 1, 1, 1, 1]], // 1: the button stands beside the name
    ['Upper body strength and conditioning, second week', [0, 0, 0, 0, 0, 0, 0, 0, 0], [3, 4, 4, 3, 4, 4, 3, 4, 4]],
  ])('on a small phone and with large text the button turns under the name and both are whole: %s', async (name, stands, lines) => {
    read = () => week([{ ...TUE, name }]);
    await render(app({ clientId: 'c1', clientName: 'Jordan Reyes' }));
    await titled(name);
    const [beside, high]: number[][] = [[], []];
    for (const width of [320, 360, 390]) for (const fontScale of [1, 1.3, 2]) {
      const all = onPhone([uncut(screen.getByTestId('plan-day') as unknown as Part) as Part], { width, height: 1200, fontScale });
      const [words, open] = ['plan-day-title', 'plan-note-open'].map((id) => all.find((p) => p.part.props.testID === id)!);
      const label = all.slice(all.indexOf(open)).find((p) => p.part.type === 'Text')!;
      const next = open.y < words.y + words.height;
      beside.push(Number(next));
      high.push(Math.round(words.height / (40 * Math.min(fontScale, 1.3))));
      expect([words.x, open.x + open.width <= width - 24, open.height >= 44, label.height <= 22 * Math.min(fontScale, 1.6) + 1]).toEqual([24, true, true, true]);
      expect(next ? words.x + words.width <= open.x - 12 : [open.x, words.width]).toEqual(next ? true : [24, width - 48]);
    }
    expect([beside, high]).toEqual([stands, lines]);
  }, 120_000);
});

it.each([['Push day'], ['Upper body strength and conditioning with accessories']])('which of two workouts is over stands whole on every phone and with every size of text: %s', async (name) => {
  read = () => week([{ ...PUSH, name, state: 'left_out', can_change: false }, { ...TUE, name, state: 'done', can_change: false }]);
  await render(app({ clientId: 'c1', clientName: 'Jordan Reyes', day: '2026-10-13' }));
  await titled('Tuesday has 2 workouts.');
  /** The rows with that label, each with its texts: what the row says stands in it, and no word is wider than its room. */
  const whole = (label: string, room: number) => {
    const page = screen.getByTestId('plan-day') as unknown as Part;
    for (const [width, height] of [[320, 568], [360, 640], [390, 844]]) for (const fontScale of [1, 1.3, 2]) {
      const all = onPhone([page], { width, height, fontScale });
      const at = all.findIndex((p) => p.part.props.accessibilityLabel === label);
      expect([label, at > 0]).toEqual([label, true]);
      const row = all[at];
      const inside = all.slice(at + 1).filter((p) => p.part.type === 'Text' && p.y >= row.y && p.y < row.y + row.height);
      expect([row.height >= 44, inside.length, row.x >= 0, row.x + row.width <= width]).toEqual([true, room, true, true]);
      expect(inside.filter((p) => p.x < row.x || p.x + p.width > row.x + row.width || p.y + p.height > row.y + row.height + 1) // the engine rounds a text up to its third of a point
        .map((p) => ({ width, fontScale, text: textOf(p.part), at: [p.x, p.y, p.width, p.height], row: [row.x, row.y, row.width, row.height] }))).toEqual([]);
      for (const { part, width: wide } of inside) {
        // Every word by itself, on a line without an end: an icon is no word.
        const words = textOf(part).split(' ').filter((w) => /\w/.test(w));
        const family = (StyleSheet.flatten(part.props.style as object) as { fontFamily?: string }).fontFamily ?? '';
        const style = [part.props.style, /^Inter/.test(family) && { fontFamily: 'Inter_600SemiBold' }, { alignSelf: 'flex-start' }]; // the name in the line is the strong one
        const alone = onPhone(words.map((w) => ({ ...part, props: { ...part.props, style }, children: [w] })), { width: 5_000, height, fontScale }).slice(1);
        expect(alone.filter((w) => w.width > wide + 0.5).map((w) => textOf(w.part))).toEqual([]);
      }
    }
  };
  whole(`${name}, 3 exercises, done`, 3); // the name, the number with its ending, the chevron
  whole(`${name}, 3 exercises, left out`, 3);
  await tap(`${name}, 3 exercises, done`);
  await titled(name);
  whole(`Also on this day: ${name}, left out`, 2);
  await tap(`Also on this day: ${name}, left out`);
  whole(`Also on this day: ${name}, done`, 2);
}, 120_000);

// PLAN-DAY-DOORS-M turned this round: until then nothing opened the page.
it('two places in the app name the page: the clients\' stack with its route, and the client\'s file, which pushes it', () => {
  const src = path.join(__dirname, '../../../..');
  const names = (readdirSync(src, { recursive: true, encoding: 'utf8' })).filter((f) => /\.tsx?$/.test(f) && !/__tests__|client-plan/.test(f));
  expect(names.length).toBeGreaterThan(1000);
  expect(names.filter((f) => /client-plan\/ClientPlanScreen|['"]ClientPlan['"]/.test(readFileSync(path.join(src, f), 'utf8')))).toEqual(['navigation/CoachNavigator.tsx', 'screens/coach/ClientDetailScreen.tsx']);
  // Pushed, never navigated to: an open page with an unsent change is not turned into another one.
  expect(readFileSync(path.join(src, 'screens/coach/ClientDetailScreen.tsx'), 'utf8').match(/navigation\.\w+\('ClientPlan'/g)).toEqual(["navigation.push('ClientPlan'"]);
});
