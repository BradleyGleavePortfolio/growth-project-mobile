/**
 * PLAN-DAY-UNDO-M: a sent change taken back with one tap on the arrow, on the real page, exercise page, draft and
 * navigator. Only the server, the names of the exercises and the signed-in coach are made up.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, ScrollView, StyleSheet, Text } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { onPhone, type Part } from '../../../../testSupport/phoneScreen';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { authEvents } from '../../../../utils/authEvents';
import ClientPlanScreen from '../ClientPlanScreen';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';

let mockCoach: { id: string; name: string } | null;
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn(), post: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: () => ({ names: { squat: 'Back squat', bench: 'Bench press' }, loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => mockCoach, onUserCacheChange: () => () => undefined }));

const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
const day = (id: string, date: string, name: string, more: Partial<PlanDay> = {}): PlanDay => ({
  id, day: date, name, type: 'strength', program: { id: 'p', name: 'Strength foundations', week: 3, weeks: 6 }, program_day: 2, state: 'open', can_change: true, version: `${id}1`, note: null,
  kept_earlier: false, exercises: [row(1, 'squat'), row(2, 'bench')], removed: [], ...more,
});
const TUE = day('tue', '2026-10-13', 'Full body A');
const THU = day('thu', '2026-10-15', 'Lower body', { program_day: 4 });
const NEXT = day('tue2', '2026-10-20', 'Full body A');
const ahead = (id: string, date: string, program_day = 2) => ({ id, day: date, program_id: 'p', program_day, keys: ['squat', 'bench'] });
const AHEAD = [ahead('tue', '2026-10-13'), ahead('thu', '2026-10-15', 4), ahead('tue2', '2026-10-20'), ahead('tue3', '2026-10-27'), ahead('tue4', '2026-11-03')];
const TUESDAYS = ['tue2', 'tue3', 'tue4'];
let can: string[];
const week = (days: PlanDay[] = [TUE, THU], more: Partial<PlanWeek> = {}): PlanWeek => ({ week_start: '2026-10-12', today: '2026-10-13', can, days, ahead: AHEAD, ahead_complete: true, ...more });
/** A day after "3 sets of `reps`" was sent to it. */
const at = (d: PlanDay, reps = 11): PlanDay => ({ ...d, version: `${d.id}-${reps}`, exercises: [row(3, 'squat', { reps_or_duration_seconds: reps, was: { reps_or_duration_seconds: 10 } }), row(4, 'bench')] });
const answer = (d: PlanDay = at(TUE), changed = [d.id], stayed: string[] = [], change_id = 'c1') => ({ data: { change_id, day: d, changed, stayed } });
const back = (went: string[], stayed: string[] = []) => ({ data: { back: went, stayed } });
const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const LOST = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });

const [get, put, post] = [api.get, api.put, api.post] as jest.Mock[];
/** What the server has now, by the week that is asked for. */
let read: (asked: string, client: string) => unknown;
let client: QueryClient;
let nav: ReturnType<typeof createNavigationContainerRef>;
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
const arrow = () => screen.queryByLabelText('Undo last change');
const undo = () => tap('Undo last change');
const reps = (n: number) => screen.queryAllByText(`3 \u00d7 ${n}`).length;
const card = () => screen.queryByTestId('plan-send-card');
const spoken = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.flat();
const more = async (times = 1) => {
  await tap(/^Back squat, 3 sets of/);
  for (let i = 0; i < times; i += 1) await tap('Increase reps');
  await fireEvent.press(screen.getByTestId('plan-exercise-done'));
};
const send = () => fireEvent.press(screen.getByTestId('plan-send'));
/** One change is sent, and the server has `then` in the open week from now on. */
const change = async (then: PlanDay[], gave = answer()) => { put.mockResolvedValueOnce(gave); await more(); read = () => week(then); await send(); await tick(); };
const sent = async () => { await show(); await change([at(TUE), THU]); };
const asked = () => post.mock.calls.map(([url, body, config]) => ({ url, body, key: config.headers['Idempotency-Key'] }));
const kept = () => client.getQueryCache().findAll({ queryKey: ['coach-client-plan', 'c1'] }).map((q) => q.queryKey[2]);
const later = () => { const it: { come: (a: unknown) => Promise<void> } = {} as never; const p = new Promise((yes) => { it.come = (a) => act(async () => yes(a)); }); return Object.assign(it, { p }); };
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

const BACK = 'Your change is taken back.';
const ELSEWHERE = 'This day was changed somewhere else. Here it is now.';
const NOT_SAVED = 'That did not save. Check your connection, then try again.';

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  mockCoach = { id: 'sam', name: 'Sam Carter' };
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } }); // as the app's own
  can = ['save', 'later', 'undo'];
  read = () => week();
  get.mockReset().mockImplementation(async (url: string, config?: { params?: { week?: string } }) => {
    const from = config?.params?.week;
    return { data: from === '2026-10-19' ? week([NEXT], { week_start: from }) : await read(from ?? 'now', url.split('/')[3]) };
  });
  put.mockReset();
  post.mockReset();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  foreground = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => { foreground.push(cb as never); return { remove: () => { foreground = foreground.filter((f) => f !== cb); } } as never; });
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('one tap', () => {
  it.each<[string, string[], string[], string]>([
    ['all go back', ['tue', ...TUESDAYS], [], BACK], ['one stays', ['tue', 'tue2', 'tue3'], ['tue4'], `${BACK} 1 stays as it was.`],
    ['the open day and one more stay', ['tue2', 'tue3'], ['tue', 'tue4'], `${BACK} 2 stay as they were.`],
  ])('takes the sent change back from every day it reached: %s', async (_, went, stayed, words) => {
    await show();
    expect(arrow()).toBeNull();
    await tap('Next week');
    await titled('Full body A');
    await tap('Previous week');
    await tick();
    await change([at(TUE), THU], answer(at(TUE), ['tue', ...TUESDAYS]));
    client.setQueryData(['coach-client-plan', 'c1', '2026-10-19'], week([at(NEXT)], { week_start: '2026-10-19' }));
    expect([reps(11), arrow()]).toEqual([1, expect.anything()]);
    const toTop = jest.spyOn((ScrollView as unknown as { prototype: Record<string, jest.Mock> }).prototype, 'scrollTo');
    [get, HapticService.success as jest.Mock, toTop].forEach((m) => m.mockClear());
    post.mockResolvedValue(back(went, stayed));
    read = () => week();
    await undo();
    await tick();
    expect(asked()).toEqual([{ url: '/coach/clients/c1/plan-days/undo', body: { change_id: 'c1', ids: ['tue', ...TUESDAYS] }, key: expect.stringMatching(/^[0-9a-f-]{36}$/) }]);
    expect(asked()[0].key).not.toBe(put.mock.calls[0][2].headers['Idempotency-Key']);
    expect([get.mock.calls.map(([, c]) => c.params.week), kept(), reps(11), arrow()]).toEqual([['2026-10-12'], ['2026-10-12'], 0, null]);
    expect(card()).toHaveTextContent(new RegExp(`^${words}$`));
    expect([spoken().pop(), (HapticService.success as jest.Mock).mock.calls.length, (Alert.alert as jest.Mock).mock.calls.length]).toEqual([words, 1, 0]);
    expect(toTop).toHaveBeenLastCalledWith({ y: 0, animated: false }); // the card stands at the top of the day
  });
  it.each<[string, () => PlanWeek, string, RegExp?]>([
    ['finished', () => week([{ ...at(TUE), state: 'done', can_change: false }, THU]), 'Jordan has finished this workout, so it stays as it was.'],
    ['no longer on the plan', () => week([THU], { ahead: AHEAD.slice(1) }), "Full body A is no longer on Jordan's plan."],
    ['changed since', () => week([at(TUE, 6), THU]), ELSEWHERE],
    ['moved into another week', () => week([THU], { ahead: [ahead('tue', '2026-10-21'), ...AHEAD.slice(1)] }), ELSEWHERE, /^Wed, Oct 21$/],
    ['changed and moved to Friday', () => week([THU, { ...at(TUE, 6), day: '2026-10-16' }]), ELSEWHERE, /^Fri, Oct 16$/],
  ])('nothing went back: the day is read and its line stands: %s', async (_, now, line, date = /Tue, Oct 13$/) => {
    await sent();
    (HapticService.success as jest.Mock).mockClear();
    post.mockResolvedValue(back([], ['tue']));
    read = now;
    await undo();
    await tick();
    expect(card()).toHaveTextContent(line);
    expect(screen.queryAllByText(date).length).toBe(1);
    expect([asked()[0].body.ids, spoken().pop(), arrow(), (HapticService.success as jest.Mock).mock.calls.length]).toEqual([['tue'], line, null, 0]); // "Just this day" goes with the arrow too
  });
  it('nothing went back, as the client left the day out: the day itself says it, once', async () => {
    await show({ clientName: '' });
    await change([at(TUE), THU]);
    post.mockResolvedValue(back([], ['tue']));
    read = () => week([{ ...at(TUE), state: 'left_out', can_change: false }, THU]);
    await undo();
    await tick();
    expect([screen.queryAllByText('Your client left this day out.').length, spoken().pop()]).toEqual([1, 'Your client left this day out.']);
  });
  it('no answer: what the client has now is read, and the next tap on the arrow sends the same request with the same key', async () => {
    await sent();
    read = () => week(); // it had reached the server
    post.mockRejectedValueOnce(LOST).mockRejectedValueOnce(refusal(500)).mockResolvedValue(back(['tue']));
    for (let i = 0; i < 2; i += 1) {
      await undo();
      await tick();
      expect([card()?.props.testID, spoken().pop(), arrow(), reps(11)]).toEqual(['plan-send-card', NOT_SAVED, expect.anything(), 0]);
    }
    await undo();
    await tick();
    expect(asked()).toEqual([asked()[0], asked()[0], asked()[0]]);
    expect(card()).toHaveTextContent(BACK);
  });
  it('unsent steps go first, one a tap, then the sent change', async () => {
    await sent();
    await more();
    await more();
    post.mockResolvedValue(back(['tue']));
    for (const n of [12, 11]) { await undo(); expect([reps(n), post.mock.calls.length]).toEqual([1, 0]); }
    read = () => week();
    await undo();
    await tick();
    expect([post.mock.calls.length, reps(10), arrow()]).toEqual([1, 2, null]);
  });
  it('goes on a finished day as well: the later ones can still go back', async () => {
    await show();
    const done: PlanDay = { ...at(TUE), state: 'done', can_change: false };
    await change([done, THU], answer(done, ['tue', 'tue2']));
    client.setQueryData(['coach-client-plan', 'c1', '2026-10-19'], week([at(NEXT)], { week_start: '2026-10-19' }));
    post.mockResolvedValue(back(['tue2'], ['tue']));
    await undo();
    await tick();
    expect([card()?.props.testID, kept()]).toEqual(['plan-send-card', ['2026-10-12']]);
    expect(card()).toHaveTextContent(`${BACK} 1 stays as it was.`);
  });
  it('it went back but the week does not load: the changed day does not stand under those words', async () => {
    await sent();
    post.mockResolvedValue(back(['tue']));
    read = () => { throw refusal(400); };
    await undo();
    await tick();
    expect([reps(11), card(), screen.queryAllByText('The plan did not load.').length, spoken().pop()]).toEqual([0, null, 1, BACK]);
    read = () => week();
    await tap('Try again');
    await tick();
    expect([reps(10), arrow()]).toEqual([2, null]);
    expect(card()).toHaveTextContent(BACK);
  });
  it('nothing went back and the week does not load: that is not known, so the arrow stays', async () => {
    await sent();
    post.mockResolvedValue(back([], ['tue']));
    read = () => { throw refusal(400); };
    await undo();
    expect(card()).toHaveTextContent(NOT_SAVED);
    expect(arrow()).not.toBeNull();
  });
  it('the client is not the coach\'s any more: nothing of the plan stays in sight', async () => {
    await sent();
    post.mockRejectedValue(refusal(403));
    read = () => { throw refusal(403); };
    await undo();
    await tick();
    expect([screen.queryByTestId('plan-day-title'), arrow(), spoken().includes(NOT_SAVED), screen.queryAllByText('The plan did not load.').length]).toEqual([null, null, false, 1]);
  });
});

describe('while it runs', () => {
  it('two quick taps are one request, the arrow is dim and says that it is off, and nothing leaves the day', async () => {
    const it = later();
    await sent();
    post.mockReturnValue(it.p);
    await act(async () => { const { onClick } = arrow()!.props; for (let i = 0; i < 2; i += 1) onClick({ stopPropagation: () => undefined }); });
    expect([post.mock.calls.length, arrow()?.props.accessibilityState.disabled, StyleSheet.flatten(arrow()?.props.style).opacity, card()]).toEqual([1, true, 0.38, null]);
    await tap('Thursday 15, planned, Lower body');
    await tap(/^Back squat, 3 sets of/);
    expect([screen.queryByTestId('plan-exercise-page'), reps(11)]).toEqual([null, 1]);
    read = () => week();
    await it.come(back(['tue']));
    expect([reps(10), arrow()]).toEqual([2, null]);
    await more();
    put.mockResolvedValue(answer(at(TUE)));
    await send(); // the day is as it was read after the answer, and can be changed at once
    expect(put.mock.calls[1][1].version).toBe('tue1');
  });
  it('Send and the arrow in one moment: the new change goes out, and the one before it is not taken back', async () => {
    const it = later();
    await sent();
    await more();
    put.mockReturnValue(it.p);
    await act(async () => { const both = [screen.getByTestId('plan-send').props, arrow()!.props]; for (const { onClick } of both) onClick({ stopPropagation: () => undefined }); });
    read = () => week([at(TUE, 12), THU]);
    await it.come(answer(at(TUE, 12), ['tue'], [], 'c2'));
    await tick();
    expect([put.mock.calls.length, post.mock.calls.length, reps(12)]).toEqual([2, 0, 1]);
    await undo();
    expect(asked()[0].body.change_id).toBe('c2');
  });
  it('a read that began before the answer does not bring the change back', async () => {
    const [slow, old] = [later(), later()];
    await sent();
    await tick(6_000);
    read = () => old.p;
    await act(async () => { foreground.forEach((f) => f('active')); });
    post.mockReturnValue(slow.p);
    await undo();
    read = () => week();
    await slow.come(back(['tue']));
    await old.come(week([at(TUE), THU]));
    await tick();
    expect(reps(10)).toBe(2);
    expect(card()).toHaveTextContent(BACK);
  });
  it.each<[string, () => Promise<unknown>]>([
    ['opened another client', async () => { await act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never)); await titled('Legs'); }],
    ['lost the page with the whole app behind it', async () => { await screen.unmount(); }], // Back waits (clientPlanUndoStays.test.tsx)
  ])('an answer after the coach has %s says nothing there, and no old week is left', async (_, go) => {
    const it = later();
    await sent();
    post.mockReturnValue(it.p);
    await undo();
    read = (_week, who) => (who === 'c2' ? week([{ ...TUE, name: 'Legs' }]) : week());
    await go();
    const reads = get.mock.calls.length;
    await it.come(back(['tue']));
    expect([card(), arrow(), spoken().includes(BACK), kept(), get.mock.calls.length]).toEqual([null, null, false, [], reads]);
  });
  it('another client opens while the week is read after the answer: nothing is said there', async () => {
    const it = later();
    await sent();
    post.mockResolvedValue(back(['tue']));
    read = (_week, who) => (who === 'c2' ? week([{ ...TUE, name: 'Legs' }]) : it.p);
    await undo();
    await act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never));
    await titled('Legs');
    await it.come(week());
    await tick();
    expect([card(), arrow(), spoken().includes(BACK)]).toEqual([null, null, false]);
  });
});

describe('what can be taken back', () => {
  it('is kept by workout while the page is open: another day and week and back; on any other workout there is no arrow', async () => {
    const wrote = jest.spyOn(AsyncStorage, 'setItem');
    await show();
    await change([at(TUE), THU], answer(at(TUE), ['tue', 'tue2']));
    await tap('Thursday 15, planned, Lower body');
    await titled('Lower body');
    expect(arrow()).toBeNull();
    await tap('Next week');
    await titled('Full body A');
    expect(arrow()).toBeNull(); // changed along with it, but not here
    await tap('Previous week');
    await tap('Tuesday 13, today, Full body A');
    expect([reps(11), arrow(), wrote.mock.calls.length]).toEqual([1, expect.anything(), 0]);
    await act(async () => { nav.dispatch(StackActions.popToTop()); });
    await act(async () => { nav.dispatch(StackActions.push('ClientPlan', { clientId: 'c1', clientName: 'Jordan Reyes' })); });
    await titled('Full body A');
    expect([reps(11), arrow()]).toEqual([1, null]);
  });
  it('a newer change of the workout takes its place, also one that came from another day; one that changed nothing does not', async () => {
    await show();
    await tap('Thursday 15, planned, Lower body');
    await titled('Lower body');
    await change([TUE, at(THU)], answer(at(THU), ['thu'], [], 'thursday'));
    await tap('Tuesday 13, today, Full body A');
    await change([at(TUE), at(THU, 12)], answer(at(TUE), ['tue', 'thu'], [], 'both'));
    await tap('Thursday 15, planned, Lower body');
    await change([at(TUE), at(THU, 12)], answer(at(THU, 12), [], [], 'nothing'));
    post.mockResolvedValue(back(['tue', 'thu']));
    read = () => week();
    await undo();
    await tick();
    expect([asked()[0].body, arrow()]).toEqual([{ change_id: 'both', ids: ['tue', 'thu'] }, null]);
    await tap('Tuesday 13, today, Full body A');
    expect(arrow()).toBeNull(); // the same change, taken back
    await change([at(TUE), THU], answer(at(TUE), ['tue'], [], 'first'));
    await change([at(TUE, 12), THU], answer(at(TUE, 12), ['tue'], [], 'second'));
    await undo();
    expect(asked()[1].body.change_id).toBe('second');
  });
  it('a change of another workout keeps its own arrow: before, during and after the undo of this one', async () => {
    await show();
    await tap('Thursday 15, planned, Lower body');
    await titled('Lower body');
    await change([TUE, at(THU)], answer(at(THU), ['thu'], [], 'thursday'));
    await tap('Tuesday 13, today, Full body A');
    await change([at(TUE), at(THU)], answer(at(TUE), ['tue'], [], 'tuesday')); // reaches Tuesday alone
    post.mockResolvedValueOnce(back(['tue'])).mockResolvedValueOnce(back(['thu']));
    read = () => week([TUE, at(THU)]);
    await undo();
    await tick();
    expect([asked()[0].body, arrow()]).toEqual([{ change_id: 'tuesday', ids: ['tue'] }, null]);
    await tap('Thursday 15, planned, Lower body');
    expect(arrow()).not.toBeNull(); // that change can still go back
    await undo();
    await tick();
    expect(asked()[1].body).toEqual({ change_id: 'thursday', ids: ['thu'] });
  });
  it('signed in as somebody else: it is gone', async () => {
    await sent();
    mockCoach = { id: 'kim', name: 'Kim Park' };
    await act(async () => { authEvents.emit('login'); });
    expect([reps(11), arrow()]).toEqual([1, null]);
  });
  it('a server that cannot take a change back shows no arrow after Send', async () => {
    can = ['save', 'later'];
    await sent();
    expect([reps(11), arrow()]).toEqual([1, null]);
  });
});

describe('a first tap for later days whose answer was lost, then another tap', () => {
  const sees = 'Jordan sees the change the next time this workout opens. Done days and a workout in progress stay as they were.';
  const first = async () => {
    put.mockRejectedValueOnce(LOST);
    await show();
    await more();
    await fireEvent.press(screen.getByTestId('plan-days-program'));
    read = () => week([at(TUE), THU]); // read behind the page at once
    await send();
    await tick();
  };
  const puts = () => put.mock.calls.map(([, body, config]) => ({ also: body.also, version: body.version, key: config.headers['Idempotency-Key'] }));
  it('it had reached the server: asked with its key, never to write again, the page says what it did, and the arrow takes it back', async () => {
    await first();
    await fireEvent.press(screen.getByTestId('plan-days-day'));
    put.mockRejectedValueOnce(refusal(409, 'day_changed')).mockResolvedValueOnce(answer(at(TUE), ['tue', 'tue2', 'tue3'], ['tue4']));
    await send();
    await tick();
    const [one, two, three] = puts();
    expect([one.also, two.also, three.also, three.key === one.key, two.key === one.key, three.version === one.version]).toEqual([TUESDAYS, undefined, TUESDAYS, true, false, false]);
    expect(spoken().pop()).toBe(`Changed for Jordan. This day and 2 later ones are changed. 1 stays as it was. ${sees}`);
    post.mockResolvedValue(back(['tue', 'tue2', 'tue3']));
    await undo();
    expect(asked()[0].body.ids).toEqual(['tue', 'tue2', 'tue3']);
  });
  it('the second tap had more in it: the page also says that this is still to do', async () => {
    await first();
    await more();
    put.mockRejectedValueOnce(refusal(409, 'day_changed')).mockResolvedValueOnce(answer(at(TUE), ['tue', ...TUESDAYS]));
    await send();
    await tick();
    expect(card()).toHaveTextContent('Your first change was saved on this day and 3 later ones. Now make the new change again.');
    expect([reps(11), screen.queryByTestId('plan-send')]).toEqual([1, null]);
  });
  it('the second tap was for more days: the page also says that this is still to do', async () => {
    await first();
    await fireEvent.press(screen.getByTestId('plan-days-exercise'));
    put.mockRejectedValueOnce(refusal(409, 'day_changed')).mockResolvedValueOnce(answer(at(TUE), ['tue', ...TUESDAYS]));
    await send();
    await tick();
    expect(puts().map((p) => p.also)).toEqual([TUESDAYS, ['thu', ...TUESDAYS], TUESDAYS]);
    expect(card()).toHaveTextContent('Your first change was saved on this day and 3 later ones. Now make the new change again.');
    expect(HapticService.success).not.toHaveBeenCalled();
  });
  it('no answer to a tap is one request: only a refusal as changed is followed by the question', async () => {
    await first();
    await fireEvent.press(screen.getByTestId('plan-days-day'));
    put.mockRejectedValueOnce(LOST);
    await send();
    await tick();
    expect(puts().map((p) => p.also)).toEqual([TUESDAYS, undefined]);
    put.mockResolvedValueOnce(answer());
    await send();
    expect(puts().map((p) => p.also)).toEqual([TUESDAYS, undefined, undefined]);
  });
  it('it had not: somebody else changed the day', async () => {
    await first();
    await fireEvent.press(screen.getByTestId('plan-days-day'));
    put.mockRejectedValue(refusal(409, 'day_changed'));
    await send();
    expect([put.mock.calls.length, arrow()]).toEqual([3, null]);
    expect(card()).toHaveTextContent('This day was changed somewhere else a moment ago. Here it is now. Make your change again.');
  });
  it('no answer to the question: the change stays, and the next tap asks again', async () => {
    await first();
    await fireEvent.press(screen.getByTestId('plan-days-day'));
    for (let i = 0; i < 2; i += 1) {
      put.mockRejectedValueOnce(refusal(409, 'day_changed')).mockRejectedValueOnce(LOST);
      await send();
      expect(card()).toHaveTextContent(NOT_SAVED);
    }
    const [one, two, ...rest] = puts().map((p) => p.key);
    expect(rest).toEqual([one, two, one]);
  });
});

const textOf = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(textOf).join(''));
it.each(['Jordan Reyes', 'Christopher Reyes'])('on every phone and with every size of text the longest words stand whole in the card: %s', async (clientName) => {
  await show({ clientName });
  const lines: string[] = [];
  const look = () => {
    for (const [width, height] of [[320, 568], [390, 844]]) for (const fontScale of [1, 1.3, 2]) {
      const all = onPhone([screen.getByTestId('plan-day') as unknown as Part], { width, height: height - 84, fontScale }); // the tabs stand under the page
      const [box, block, undoes] = [['testID', 'plan-send-card'], ['testID', 'plan-block-A'], ['accessibilityLabel', 'Undo last change']].map(([k, v]) => all.find((p) => p.part.props[k] === v));
      if (undoes) expect([undoes.width >= 44, undoes.height >= 44, undoes.x + undoes.width <= width - 10]).toEqual([true, true, true]);
      if (!box || !block) throw new Error('no card');
      const words = all.slice(all.indexOf(box) + 1, all.indexOf(block)).filter((p) => p.part.type === 'Text' && /\w/.test(textOf(p.part)));
      expect(words.length).toBeGreaterThan(0);
      for (const w of words) {
        expect([w.x >= box.x, w.x + w.width <= box.x + box.width, w.y >= box.y, w.y + w.height <= box.y + box.height + 1, w.part.props.numberOfLines]).toEqual([true, true, true, true, undefined]);
        lines.push(textOf(w.part));
      }
      expect([box.x, box.width, block.y >= box.y + box.height - 0.5]).toEqual([24, width - 48, true]);
    }
  };
  for (const then of [back(['tue', 'tue2'], ['tue3', 'tue4']), back([], ['tue'])]) {
    await change([at(TUE), THU], answer(at(TUE), ['tue', ...TUESDAYS]));
    look(); // sent, with its arrow
    post.mockResolvedValueOnce(then);
    await undo();
    await tick();
    look();
  }
  // The longest line of all: a lost first tap for later days, then a tap with more in it.
  put.mockRejectedValueOnce(LOST).mockRejectedValueOnce(refusal(409, 'day_changed')).mockResolvedValueOnce(answer(at(TUE), ['tue', 'tue2', 'tue3'], ['tue4']));
  await more();
  await fireEvent.press(screen.getByTestId('plan-days-program'));
  await send();
  await tick();
  await more();
  await send();
  await tick();
  look();
  const longest = 'Your first change was saved on this day and 2 later ones. 1 stays as it was. Now make the new change again.';
  expect(lines).toEqual(expect.arrayContaining([`${BACK} 2 stay as they were.`, ELSEWHERE, longest]));
}, 240_000);
