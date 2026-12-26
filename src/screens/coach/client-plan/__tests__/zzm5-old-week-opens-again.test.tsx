/**
 * PLAN-DAY-LATER-M: one change for later days too, on the real page, exercise page, draft and navigator. Only the server,
 * the names of the exercises and the signed-in coach are made up.
 */
jest.mock('../ClientPlanScreen', () => jest.requireActual('../zzm5ClientPlanScreen'));
import React from 'react';
import { AccessibilityInfo, Alert, AppState, ScrollView, StyleSheet, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import ClientPlanScreen from '../ClientPlanScreen';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';

const mockNames: Record<string, string> = {};
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn() } }));
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { search: async () => ({ data: { items: [{ id: 'press', name: 'leg press', bodyPart: 'legs' }], nextCursor: null, total: 1 } }), getById: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: (ids: string[]) => ({ names: Object.fromEntries(ids.filter((id) => mockNames[id]).map((id) => [id, mockNames[id]])), loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => ({ id: 'sam', name: 'Sam Carter' }), onUserCacheChange: () => () => undefined }));

const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
const day = (id: string, date: string, name: string, more: Partial<PlanDay> = {}): PlanDay => ({
  id, day: date, name, type: 'strength', program: { id: 'p', name: 'Strength foundations', week: 3, weeks: 6 }, program_day: 2, state: 'open', can_change: true, version: 'v1', note: null,
  kept_earlier: false, exercises: [row(1, 'squat'), row(2, 'bench')], removed: [], ...more,
});
const TUE = day('tue', '2026-10-13', 'Full body A');
const THU = day('thu', '2026-10-15', 'Lower body', { program_day: 4 });
const NEXT = day('tue2', '2026-10-20', 'Full body A');
const ahead = (id: string, date: string, program_day: number, keys = ['squat', 'bench']) => ({ id, day: date, program_id: 'p', program_day, keys });
const AHEAD = [ahead('tue', '2026-10-13', 2), ahead('thu', '2026-10-15', 4, ['squat']), ahead('tue2', '2026-10-20', 2), ahead('tue3', '2026-10-27', 2), ahead('tue4', '2026-11-03', 2), ahead('sat', '2026-11-07', 6, ['squat'])];
const week = (days: PlanDay[] = [TUE, THU], more: Partial<PlanWeek> = {}): PlanWeek => ({ week_start: '2026-10-12', today: '2026-10-13', can: ['save', 'later'], days, ahead: AHEAD, ahead_complete: true, ...more });
const SAVED = { ...TUE, version: 'v2', exercises: [row(3, 'squat', { reps_or_duration_seconds: 11, was: { reps_or_duration_seconds: 10 } }), row(4, 'bench')] };
const answer = (changed: string[] = ['tue'], stayed: string[] = [], d: PlanDay = SAVED) => ({ data: { change_id: 'c', day: d, changed, stayed } });
const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const LOST = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });
const TUESDAYS = ['tue2', 'tue3', 'tue4'];
const SQUATS = ['sat', 'thu', 'tue2', 'tue3', 'tue4'];

const get = api.get as jest.Mock;
const put = api.put as jest.Mock;
let read: (asked: string, client: string) => unknown;
let client: QueryClient;
let nav: ReturnType<typeof createNavigationContainerRef>;
let toTop: jest.SpyInstance;
let foreground: Array<(s: string) => void>;
const Stack = createNativeStackNavigator();
const Elsewhere = () => <Text>Elsewhere</Text>;
const titled = (words: string) => waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent(words));
const show = async (params: object = {}) => {
  nav = createNavigationContainerRef();
  await render(
    <QueryClientProvider client={client}>
      <NavigationContainer ref={nav} initialState={{ routes: [{ name: 'Clients' }, { name: 'ClientPlan', params: { clientId: 'c1', clientName: 'Jordan Reyes', ...params } }] }}>
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Clients" component={Elsewhere} /><Stack.Screen name="ClientPlan" component={ClientPlanScreen as React.ComponentType} />
        </Stack.Navigator>
      </NavigationContainer>
    </QueryClientProvider>,
  );
  await titled('Full body A');
};
const tap = (label: string | RegExp) => fireEvent.press(screen.getByLabelText(label));
const there = (words: string | RegExp) => screen.queryAllByText(words).length;
const done = () => fireEvent.press(screen.getByTestId('plan-exercise-done'));
const more = async (name = 'Back squat') => { await tap(new RegExp(`^${name}, 3 sets of`)); await tap('Increase reps'); await done(); };
const send = () => fireEvent.press(screen.getByTestId('plan-send'));
const card = () => screen.queryByTestId('plan-send-card');
const which = () => screen.queryByTestId('plan-which-days');
const radios = () => screen.queryAllByRole('radio');
/** The rows as they are read aloud, the one that is set with a star. */
const rows = () => radios().map((r) => `${r.props.accessibilityState.checked && r.props.accessibilityState.selected ? '* ' : ''}${r.props.accessibilityLabel}`);
const pick = (kind: 'day' | 'program' | 'exercise') => fireEvent.press(screen.getByTestId(`plan-days-${kind}`));
const sent = () => put.mock.calls.map(([, body, config]) => ({ body, key: config.headers['Idempotency-Key'] }));
const also = () => sent().map((s) => s.body.also);
const later = () => { const it: { come: (a: unknown) => Promise<void> } = {} as never; const p = new Promise((yes) => { it.come = (a) => act(async () => yes(a)); }); return Object.assign(it, { p }); };
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const reread = async () => { await tick(6_000); await act(async () => { foreground.forEach((f) => f('active')); }); await tick(); };
const kept = () => client.getQueryCache().findAll({ queryKey: ['coach-client-plan', 'c1'] }).map((q) => q.queryKey[2]);
const spoken = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.flat();

const DAY = 'Just this day';
const WEEKLY = 'Every Tuesday from now on. 3 later workouts, until Nov 3';
const EVERY = 'Every workout with Back squat. 5 later workouts, until Nov 7';

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  Object.assign(mockNames, { squat: 'Back squat', bench: 'Bench press', press: 'Leg press' });
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } }); // as the app's own
  read = (asked) => (asked === '2026-10-19' ? week([NEXT], { week_start: asked }) : week());
  get.mockReset().mockImplementation(async (url: string, config?: { params?: { week?: string } }) => ({ data: await read(config?.params?.week ?? 'now', url.split('/')[3]) }));
  put.mockReset().mockResolvedValue(answer());
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  foreground = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => { foreground.push(cb as never); return { remove: () => { foreground = foreground.filter((f) => f !== cb); } } as never; });
  toTop = jest.spyOn((ScrollView as unknown as { prototype: Record<string, jest.Mock> }).prototype, 'scrollTo');
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('the card', () => {
  it('stands in place of the line, one group with "Just this day" set, and each choice says its count', async () => {
    await show();
    expect(which()).toBeNull();
    await more();
    expect([rows(), card(), new Set(radios().map((r) => r.parent)).size, radios()[0].parent?.props.accessibilityRole]).toEqual([[`* ${DAY}`, WEEKLY, EVERY], null, 1, 'radiogroup']);
    expect(which()).toHaveTextContent('Just this dayEvery Tuesday from now on3 later workouts, until Nov 3Every workout with Back squat5 later workouts, until Nov 7A workout with its own numbers keeps them.Jordan gets this when you tap Send.');
    await pick('program');
    expect(rows()).toEqual([DAY, `* ${WEEKLY}`, EVERY]);
    await pick('exercise');
    expect(rows()).toEqual([DAY, WEEKLY, `* ${EVERY}`]);
    await pick('day');
    expect(rows()).toEqual([`* ${DAY}`, WEEKLY, EVERY]);
  });
  it.each<[string, () => PlanWeek]>([
    ['the server does not know later days', () => week([TUE, THU], { can: ['save'], ahead_complete: false })],
    ['nothing comes after this day', () => week([TUE], { ahead: AHEAD.slice(0, 1) })],
  ])('is the line of before when %s', async (_, server) => {
    read = server;
    await show();
    await more();
    expect([which(), screen.getByTestId('plan-send-card')]).toEqual([null, expect.anything()]);
    expect(card()).toHaveTextContent(/^Jordan gets this when you tap Send\.$/);
    await send();
    expect([Object.keys(sent()[0].body), get.mock.calls.length]).toEqual([['version', 'exercises'], server().can.includes('later') ? 2 : 1]);
  });
  it('more than 200 ahead: no choice, and one line says why, but not for a note alone', async () => {
    read = () => week([TUE, THU], { ahead_complete: false });
    await show();
    await more();
    expect(card()).toHaveTextContent('More than 200 workouts are planned, so only this day changes.Jordan gets this when you tap Send.');
    expect(which()).toBeNull();
    await tap('Undo last change');
    await fireEvent.press(screen.getByTestId('plan-note-open'));
    await fireEvent.changeText(screen.getByTestId('plan-note-box'), 'Easy');
    await fireEvent.press(screen.getByTestId('plan-note-done'));
    expect(card()).toHaveTextContent(/^Jordan gets this when you tap Send\.$/);
  });
  it('the name is that of the exercise as it was read, which an earlier change had put there', async () => {
    read = () => week([{ ...TUE, exercises: [row(1, 'press', { was: { exercise_external_id: 'squat' } }), row(2, 'bench')] }], { ahead: [...AHEAD.slice(2), ahead('x', '2026-10-21', 9, ['press'])].map((d) => ({ ...d, keys: ['press'] })) });
    await show();
    await tap(/^Leg press, 3 sets of/);
    await fireEvent.press(screen.getByText('Remove from this day'));
    expect(rows()[2]).toBe('Every workout with Leg press. 5 later workouts, until Nov 7');
    expect(which()).toHaveTextContent(/until Nov 7Jordan gets this when you tap Send\.$/); // it goes from every picked day, with its own numbers there
  });
  it('a swap: the exercise of before is named, the day stands at its top, and nothing is said about numbers that stay', async () => {
    await show();
    await tap(/^Back squat, 3 sets of/);
    await fireEvent.press(screen.getByText('Swap exercise'));
    await fireEvent.changeText(screen.getByLabelText('Search exercise catalog'), 'leg press');
    for (let i = 0; i < 2; i += 1) await tick(500);
    const { onDismiss } = screen.getByTestId('exercise-find-sheet').props;
    toTop.mockClear();
    await fireEvent.press(screen.getByText('Leg Press'));
    await act(async () => onDismiss()); // an iPhone closes the page once the sheet has gone
    expect([screen.queryByTestId('plan-exercise-page'), rows(), toTop.mock.calls.length]).toEqual([null, [`* ${DAY}`, WEEKLY, EVERY], 1]);
    expect(which()).toHaveTextContent(/until Nov 7Jordan gets this when you tap Send\.$/); // a later day may lose its old weight
    await pick('exercise');
    await send();
    expect(sent()[0].body).toMatchObject({ exercises: [{ from: 1, exercise_external_id: 'press' }, { from: 2 }], also: SQUATS });
  });
  it('without a name it says your client', async () => {
    await show({ clientName: '' });
    await more();
    expect(which()).toHaveTextContent(/Your client gets this when you tap Send\.$/);
  });
});

describe('a pick', () => {
  it('stays while it means the same days; other days, or none, set "Just this day" again for good', async () => {
    await show();
    await more();
    await pick('program');
    await more();
    expect(rows()[1]).toBe(`* ${WEEKLY}`);
    await pick('exercise');
    await more('Bench press'); // both exercises stand on Tuesdays only
    expect(rows()).toEqual([`* ${DAY}`, WEEKLY]);
    await tap('Undo last change');
    expect(rows()).toEqual([`* ${DAY}`, WEEKLY, EVERY]);
    await send();
    expect(also()).toEqual([undefined]);
  });
  it('a further change and Send at once: only this day', async () => {
    await show();
    await more();
    await pick('exercise');
    await tap(/^Bench press, 3/);
    await tap('Increase reps');
    await done();
    await send();
    expect([put.mock.calls.length, 'also' in sent()[0].body]).toEqual([1, false]);
  });
  it('does not come along to another day', async () => {
    await show();
    await more();
    await pick('program');
    await tap('Thursday 15, planned, Lower body');
    await act(async () => (Alert.alert as jest.Mock).mock.calls[0][2][1].onPress());
    await titled('Lower body');
    await more();
    expect(rows()).toEqual([`* ${DAY}`, 'Every workout with Back squat. 4 later workouts, until Nov 7']);
  });
});

describe('sending', () => {
  it('the picked days go along in the one request, two quick taps are one, and nothing can be picked while it runs', async () => {
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    await pick('program');
    const other = screen.getByTestId('plan-days-exercise').props.onClick;
    await act(async () => { const { onClick } = screen.getByTestId('plan-send').props; for (let i = 0; i < 2; i += 1) onClick({ stopPropagation: () => undefined }); });
    await act(async () => other?.({ stopPropagation: () => undefined }));
    expect([rows()[1], radios().map((r) => r.props.accessibilityState.disabled)]).toEqual([`* ${WEEKLY}`, [true, true, true]]);
    for (const r of radios()) expect(StyleSheet.flatten(r.props.style).opacity).toBe(0.38);
    expect(sent().map((s) => s.body)).toEqual([{ version: 'v1', exercises: [{ from: 1, reps_or_duration_seconds: 11 }, { from: 2 }], also: TUESDAYS }]);
    await it.come(answer(['tue', ...TUESDAYS]));
    expect(card()).toHaveTextContent(/^Changed for JordanThis day and 3 later ones are changed\.Jordan sees/);
  });
  it('no answer: the pick stays in sight, and a read in between changes neither the request nor its key', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    await pick('exercise');
    await send();
    expect(card()).toHaveTextContent('That did not save. Check your connection, then try again.');
    expect(rows()).toEqual([DAY, WEEKLY, `* ${EVERY}`]);
    read = () => week([TUE], { ahead: AHEAD.filter((d) => d.id !== 'thu') }); // the client left Thursday out
    await reread();
    expect([get.mock.calls.length, rows()]).toEqual([2, [DAY, WEEKLY, `* ${EVERY}`]]);
    await send();
    const [first, again] = sent();
    expect([first.body.also, again]).toEqual([SQUATS, first]);
    // Other days are another request; the first ones again are the first request.
    await pick('program');
    expect(card()).toBeNull();
    await send();
    await pick('exercise');
    await send();
    expect([also()[2], sent()[2].key === first.key, sent()[3]]).toEqual([TUESDAYS, false, first]);
  });
  it('no answer, then the change is discarded: what is made anew is counted from the newest read', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    await pick('program');
    await send();
    read = () => week([TUE, THU], { ahead: AHEAD.filter((d) => d.id !== 'tue3') });
    await reread();
    await tap('Thursday 15, planned, Lower body');
    await act(async () => (Alert.alert as jest.Mock).mock.calls[0][2][1].onPress());
    await tap('Tuesday 13, today, Full body A');
    await more();
    expect(rows().slice(0, 2)).toEqual([`* ${DAY}`, 'Every Tuesday from now on. 2 later workouts, until Nov 3']);
  });
  it('an unanswered request does not hold a server that no longer takes later days', async () => {
    put.mockRejectedValue(LOST);
    await show();
    await more();
    await pick('program');
    await send();
    read = () => week([TUE, THU], { can: ['save'] });
    await reread();
    await send();
    expect([which(), also()]).toEqual([null, [TUESDAYS, undefined]]);
  });
  it('a read behind the page that fails, with nothing sent, leaves the choices and the pick', async () => {
    await show();
    await more();
    await pick('program');
    read = () => { throw refusal(400); };
    await reread();
    expect([get.mock.calls.length, rows()]).toEqual([2, [DAY, `* ${WEEKLY}`, EVERY]]);
    await send();
    expect(also()).toEqual([TUESDAYS]);
  });
  it('a read that comes while nothing is sent gives the new count, and a pick of other days goes', async () => {
    await show();
    await more();
    await pick('program');
    read = () => week([TUE, THU], { ahead: AHEAD.filter((d) => d.id !== 'tue4') });
    await reread();
    expect(rows().slice(0, 2)).toEqual([`* ${DAY}`, 'Every Tuesday from now on. 2 later workouts, until Oct 27']);
  });
});

describe('after it', () => {
  it.each<[string, string[], string[], string]>([
    ['three later days', TUESDAYS, [], 'This day and 3 later ones are changed.'], ['one', ['tue2'], [], 'This day and 1 later one are changed.'],
    ['two, and one stays', ['tue2', 'tue3'], ['tue4'], 'This day and 2 later ones are changed. 1 stays as it was.'],
    ['one, and two stay', ['tue2'], ['tue3', 'tue4'], 'This day and 1 later one are changed. 2 stay as they were.'],
    ['none, and all stay', [], TUESDAYS, '3 stay as they were.'],
  ])('the card says what was reached, shown and spoken in one order: %s', async (_, changed, stayed, line) => {
    put.mockResolvedValue(answer(['tue', ...changed], stayed));
    await show();
    await more();
    await pick('program');
    await send();
    const sees = 'Jordan sees the change the next time this workout opens. Done days and a workout in progress stay as they were.';
    expect(card()).toHaveTextContent(new RegExp(`^Changed for Jordan${line}${sees}Message Jordan.$`)); // the last letter is the arrow, from the font of the icons
    expect(spoken()).toEqual([`Changed for Jordan. ${line} ${sees}`]);
  });
  it('the open week is read again behind the page and the other weeks are dropped; no later choice stands until it is in', async () => {
    await show();
    await tap('Next week');
    await waitFor(() => expect(there('Tue, Oct 20')).toBe(1));
    await tap('Previous week');
    await titled('Full body A');
    await tick();
    expect(kept()).toEqual(expect.arrayContaining(['2026-10-12', '2026-10-19']));
    await more();
    await pick('program');
    put.mockResolvedValue(answer(['tue', ...TUESDAYS]));
    const it = later();
    read = () => it.p;
    get.mockClear();
    await send();
    expect([kept(), get.mock.calls.map(([, c]) => c.params.week)]).toEqual([['2026-10-12'], ['2026-10-12']]);
    expect([there('3 \u00d7 11'), card()?.props.testID]).toEqual([1, 'plan-send-card']); // the page stands as the answer gave it
    await more();
    expect(which()).toBeNull();
    expect(card()).toHaveTextContent('Jordan gets this when you tap Send.');
    await it.come(week([SAVED, THU], { ahead: AHEAD.filter((d) => d.id !== 'tue3') }));
    await tick();
    expect(rows()).toEqual([`* ${DAY}`, 'Every Tuesday from now on. 2 later workouts, until Nov 3', 'Every workout with Back squat. 4 later workouts, until Nov 7']);
    await send();
    expect([sent()[1].body.version, also()]).toEqual(['v2', [TUESDAYS, undefined]]);
  });
  it('a read that fails behind the page leaves the sent day and offers no old count', async () => {
    await show();
    await more();
    read = () => { throw refusal(400); };
    await send();
    await tick();
    expect([there('3 \u00d7 11'), there('The plan did not load.')]).toEqual([1, 0]);
    await more();
    expect(which()).toBeNull();
  });
  it('left and opened again before that read is in: the week of before the answer gives no count, a new read does', async () => {
    await show();
    await more();
    read = () => later().p;
    await send();
    await act(async () => { nav.dispatch(StackActions.popToTop()); });
    read = () => week([SAVED, THU], { ahead: AHEAD.filter((d) => d.id !== 'tue3') });
    await act(async () => { nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes' })); });
    await tick();
    await titled('Full body A');
    await more();
    expect(rows().slice(0, 2)).toEqual([`* ${DAY}`, 'Every Tuesday from now on. 2 later workouts, until Nov 3']);
  });
  it('an answer that changed nothing reads nothing again', async () => {
    put.mockResolvedValue(answer([], TUESDAYS));
    await show();
    await more();
    await pick('program');
    await send();
    expect([card(), get.mock.calls.length]).toEqual([null, 1]);
  });
  it('refused: the choices go with the change, the open week is read once and the other weeks are dropped', async () => {
    put.mockRejectedValue(refusal(409, 'day_changed'));
    await show();
    client.setQueryData(['coach-client-plan', 'c1', '2026-10-19'], week([NEXT], { week_start: '2026-10-19' }));
    await more();
    await pick('program');
    read = () => week([TUE, THU], { ahead: AHEAD.filter((d) => d.id !== 'tue3') }); // changed there and set back: the same version again
    await send();
    expect([which(), get.mock.calls.length, kept()]).toEqual([null, 2, ['2026-10-12']]);
    await more();
    expect(rows().slice(0, 2)).toEqual([`* ${DAY}`, 'Every Tuesday from now on. 2 later workouts, until Nov 3']);
  });
  it('no answer, then the same request finds the day taken off: the first tap may have changed the others, so all weeks are read anew', async () => {
    put.mockRejectedValueOnce(LOST).mockRejectedValueOnce(refusal(404, 'not_found'));
    await show();
    client.setQueryData(['coach-client-plan', 'c1', '2026-10-19'], week([NEXT], { week_start: '2026-10-19' }));
    await more();
    await pick('program');
    await send();
    read = () => week([THU], { ahead: AHEAD.slice(1) });
    await send();
    expect([sent()[1], kept(), get.mock.calls.length, which()]).toEqual([sent()[0], ['2026-10-12'], 2, null]);
    expect(spoken().pop()).toBe("This workout is no longer on Jordan's plan.");
  });
  it('a day that somebody has set back since is counted anew, and the same change is a new request', async () => {
    await show();
    await more();
    await pick('program');
    read = () => week([TUE, THU], { ahead: AHEAD.filter((d) => d.id !== 'tue3') });
    await send();
    await tick();
    await more();
    expect(rows().slice(0, 2)).toEqual([`* ${DAY}`, 'Every Tuesday from now on. 2 later workouts, until Nov 3']);
    await pick('program');
    await send();
    expect([also(), sent()[0].key === sent()[1].key]).toEqual([[TUESDAYS, ['tue2', 'tue4']], false]);
  });
  it('an answer after the coach has left, or opened another client, says nothing there; no old week is left', async () => {
    const it = later();
    put.mockReturnValue(it.p);
    await show();
    await more();
    await pick('program');
    await send();
    read = (_w, who) => (who === 'c2' ? week([{ ...TUE, name: 'Legs' }]) : week());
    await act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never));
    await titled('Legs');
    await it.come(answer(['tue', ...TUESDAYS]));
    expect([card(), which(), spoken(), kept()]).toEqual([null, null, [], []]);
    await more();
    expect(rows()[0]).toBe(`* ${DAY}`);
    await act(async () => { nav.dispatch(StackActions.popToTop()); });
  });
});

it('the day stands at its top when the page of an exercise closes with a change and there are later days, and only then', async () => {
  await show();
  const tops = async (then: () => Promise<unknown>) => { toTop.mockClear(); await then(); return toTop.mock.calls.length; };
  expect(await tops(() => more())).toBe(1);
  expect(toTop).toHaveBeenLastCalledWith({ y: 0, animated: false });
  expect(await tops(async () => { await tap(/^Back squat, 3 sets of/); await done(); })).toBe(0); // nothing new
  expect(await tops(() => pick('program') as unknown as Promise<unknown>)).toBe(0);
  await cleanup();
  client.clear();
  read = () => week([TUE, THU], { can: ['save'] });
  await show();
  expect(await tops(() => more())).toBe(0);
});

const textOf = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(textOf).join(''));
it.each([
  ['Jordan Reyes', 'Back squat'],
  ['Christopher Reyes', 'Single-leg Romanian deadlift with dumbbells and a slow way down'],
])('on every phone and with every size of text each row and the foot stand whole: %s, %s', async (clientName, squat) => {
  mockNames.squat = squat;
  put.mockResolvedValue(answer(['tue', 'tue2'], ['tue3', 'tue4']));
  await show({ clientName });
  await tap(new RegExp(`^${squat}, 3`));
  await tap('Increase reps');
  await done();
  const inside = (p: Placed, box: Placed) => p.x >= box.x && p.x + p.width <= box.x + box.width + 0.5 && p.y >= box.y && p.y + p.height <= box.y + box.height + 1;
  const each = (check: (all: Placed[], id: (name: string) => Placed, phone: { width: number; height: number; fontScale: number }) => void) => {
    for (const [width, height] of [[320, 568], [375, 667], [390, 844]]) for (const fontScale of [1, 1.3, 2]) {
      const phone = { width, height: height - 84, fontScale }; // the tabs stand under the page
      const all = onPhone([screen.getByTestId('plan-day') as unknown as Part], phone);
      check(all, (name) => all.find((p) => p.part.props.testID === name)!, phone);
    }
  };
  /** Every word fits its room, so a text turns between words only. */
  const whole = (texts: Placed[], fontScale: number) => {
    for (const { part, width } of texts) {
      const words = textOf(part).split(' ').map((w) => ({ ...part, props: { ...part.props, style: [part.props.style, { alignSelf: 'flex-start' }] }, children: [w] }));
      expect(onPhone(words, { width: 5_000, height: 800, fontScale }).slice(1).filter((w) => w.width > width + 0.5).map((w) => textOf(w.part))).toEqual([]);
    }
  };
  each((all, id, { width, height, fontScale }) => {
    const [box, foot] = [id('plan-which-days'), id('plan-send')];
    expect([box.x, box.width, foot.y + foot.height <= height - 8, foot.height >= 54]).toEqual([24, width - 48, true, true]);
    // What stands in the card, by the page's own order: the foot lies over the part of the page that is out of sight.
    const own = all.slice(all.indexOf(box) + 1, all.indexOf(id('plan-block-A')));
    const texts = own.filter((p) => p.part.type === 'Text' && inside(p, box));
    expect(texts.length).toBe(7); // three names, two counts, two sentences
    let end = box.y;
    for (const kind of ['day', 'program', 'exercise']) {
      const line = id(`plan-days-${kind}`);
      const [round, ...words] = own.slice(own.indexOf(line) + 1).filter((p) => inside(p, line) && (p.part.type === 'Text' || p.width === 22));
      expect([line.height >= 44, line.y >= end - 0.5, inside(line, box), round.width, round.height, words.length]).toEqual([true, true, true, 22, 22, kind === 'day' ? 1 : 2]);
      for (const w of words) expect([w.x, w.x + w.width <= line.x + line.width]).toEqual([round.x + 34, true]);
      if (words[1]) expect(words[1].y).toBeGreaterThanOrEqual(words[0].y + words[0].height - 1); // the engine rounds a text up to its third of a point
      end = line.y + line.height;
    }
    expect(id('plan-block-A').y).toBeGreaterThanOrEqual(box.y + box.height - 0.5);
    whole(texts, fontScale);
  });
  await pick('program');
  await send();
  each((all, id, { fontScale }) => {
    const box = id('plan-send-card');
    const texts = all.slice(all.indexOf(box) + 1, all.indexOf(id('plan-block-A'))).filter((p) => p.part.type === 'Text' && inside(p, box) && /\w/.test(textOf(p.part)));
    expect(texts.length).toBe(4);
    whole(texts, fontScale);
  });
}, 240_000);
