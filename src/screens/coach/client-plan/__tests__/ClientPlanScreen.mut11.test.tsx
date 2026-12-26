/** PLAN-DAY-PAGE-M: the coach's page of one client's own days, against a pretend server. */
jest.mock('../ClientPlanScreen', () => jest.requireActual('../ClientPlanScreen.mut11'));
import React from 'react';
import { AppState, RefreshControl, ScrollView, StyleSheet } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { colors } from '../../../../theme/tokens';
import ClientPlanScreen, { type ClientPlanParamList } from '../ClientPlanScreen';
import type { PlanDay, PlanRow, PlanWeek } from '../planTypes';
import { mondayOf } from '../planWeek';

const mockNav = { goBack: jest.fn() };
let mockParams: ClientPlanParamList['ClientPlan'];
let mockNames: Record<string, string>;
let mockAsked: string[];
const mockFocus = new Set<() => void>();
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn() } }));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNav,
  useRoute: () => ({ params: mockParams }),
  usePreventRemove: jest.fn(),
  useFocusEffect: (cb: () => void) => {
    const { useEffect } = jest.requireActual('react');
    useEffect(() => { mockFocus.add(cb); const off = cb() as unknown as (() => void) | undefined; return () => { mockFocus.delete(cb); off?.(); }; }, [cb]);
  },
}));
/** Each time the day is drawn: the Monday of the answer it is drawn from, and the day. */
const mockDrawn: Array<[string, string]> = [];
jest.mock('../PlanDayBody', () => {
  const real = jest.requireActual('../PlanDayBody');
  return { ...real, PlanDayBody: (p: { week: { week_start: string }; day: string }) => { mockDrawn.push([p.week.week_start, p.day]); return real.PlanDayBody(p); } };
});
jest.mock('../../../../hooks/useExerciseNames', () => ({ useExerciseNames: (ids: string[]) => { mockAsked = ids; return { names: mockNames, loading: false, bodyWeight: {} }; } }));
jest.mock('../../../../ui/haptics/haptics.service', () => ({ HapticService: { selection: jest.fn(), softImpact: jest.fn() } }));

const FOUNDATIONS = { id: 'p1', name: 'Strength foundations', week: 3, weeks: 6 };
const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
const day = (id: string, date: string, name: string, more: Partial<PlanDay> = {}): PlanDay => ({
  id, day: date, name, type: 'strength', program: FOUNDATIONS, program_day: 1, state: 'open', can_change: true, version: 'v', note: null,
  kept_earlier: false, exercises: [row(1, 'squat'), row(2, 'bench')], removed: [], ...more,
});
const DONE = { state: 'done', can_change: false } as const;
const MON = day('mon', '2026-10-12', 'Upper body', DONE);
const AHEAD = [{ id: 'last', day: '2026-11-03', program_id: 'p1', program_day: 1, keys: [] }];
const TUE = day('tue', '2026-10-13', 'Full body A');
const PUSH = day('push', '2026-10-13', 'Push day', { program: null, exercises: [row(1, 'press')] });
const THU = day('thu', '2026-10-15', 'Lower body');
const week = (days: PlanDay[], more: Partial<PlanWeek> = {}): PlanWeek =>
  ({ week_start: '2026-10-12', today: '2026-10-13', can: [], days, ...more });
const NEXT = week([day('n1', '2026-10-20', 'Full body A', { program: { ...FOUNDATIONS, week: 4 } })], { week_start: '2026-10-19' });

type Answer = PlanWeek | Record<string, unknown> | Error | Promise<unknown>;
const get = api.get as jest.Mock;
/** What the server says to each call: by client and by the week that was asked for ('now' when none was). */
let server: (client: string, asked: string) => Answer;
const calls = () => get.mock.calls.map(([url, config]) => [url, config?.params?.week ?? 'now']);
const refusal = (status: number) => Object.assign(new Error(String(status)), { response: { status } });

let client: QueryClient;
let foreground: Array<(s: string) => void>;
const page = () => <QueryClientProvider client={client}><ClientPlanScreen /></QueryClientProvider>;
const show = async (params: Partial<ClientPlanParamList['ClientPlan']> = {}) => {
  mockParams = { clientId: 'c1', clientName: 'Jordan Reyes', ...params };
  return render(page());
};
const settled = (text: string) => waitFor(() => expect(screen.getByTestId('plan-day-title')).toHaveTextContent(text));
const chosen = () => screen.getAllByRole('button').filter((b) => b.props.accessibilityState?.selected).map((b) => b.props.accessibilityLabel);
/** Second by second, as the page would draw in between. */
const seconds = async (n: number) => { for (let i = 0; i < n; i += 1) await act(async () => { await jest.advanceTimersByTimeAsync(1_000); }); };
const press = (label: string) => fireEvent.press(screen.getByLabelText(label));

beforeEach(() => {
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') }); // the coach's own phone: another day, month and year
  client = new QueryClient();
  mockNames = { squat: 'Back squat', bench: 'Bench press', press: 'Incline press', pull: 'Pull-up', push: 'Push-up', plank: 'Plank', legpress: 'Leg press', rdl: 'Romanian deadlift' };
  foreground = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => {
    foreground.push(cb as (s: string) => void);
    return { remove: () => { foreground = foreground.filter((f) => f !== cb); } } as never;
  });
  get.mockReset().mockImplementation(async (url: string, config?: { params?: { week?: string } }) => {
    const answer = await server(url.split('/')[3], config?.params?.week ?? 'now');
    if (answer instanceof Error) throw answer;
    return { data: answer };
  });
  server = (_, asked) => (asked === '2026-10-19' ? NEXT : week([MON, TUE, THU]));
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('the day', () => {
  it('opens today with the week in the top, and asks for no week and no day of its own', async () => {
    await show();
    await settled('Full body A');
    expect(calls()).toEqual([['/coach/clients/c1/plan-days', 'now']]);
    const top = within(screen.getByTestId('plan-top'));
    for (const words of ['Jordan Reyes', 'Strength foundations', "Jordan's own copy \u00b7 This week", 'Week 3 of 6', '1/3']) expect(top.getByText(words)).toBeTruthy();
    expect(top.getByLabelText('1 of 3 done')).toBeTruthy();
    expect(screen.getByText('Today \u00b7 Tue, Oct 13')).toBeTruthy();
    expect(chosen()).toEqual(['Tuesday 13, today, Full body A']);
    expect(screen.getAllByLabelText('Tuesday 13, today, Full body A')).toHaveLength(1); // said once: the mark inside is hidden
    const ink = (n: string) => StyleSheet.flatten(screen.getByText(n, { includeHiddenElements: true }).props.style).color === colors.ink;
    expect([ink('13'), ink('14'), ink('15')]).toEqual([true, false, false]); // the white disc
    await seconds(10);
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('shows each exercise with letter, numbers, weight, rest and note, and says them in one piece', async () => {
    const G = { superset_group_id: 'g' };
    server = () => week([{ ...TUE, exercises: [
      row(1, 'squat', { weight_lbs: 185, notes: 'REPS. Pause one second.' }), row(2, 'plank', { unit: 'seconds', reps_or_duration_seconds: 60, rest_seconds: 0, weight_lbs: 0 }),
      row(3, 'pull', { ...G, reps_or_duration_seconds: 8, rest_seconds: null }), row(4, 'push', { ...G, sets: 4, notes: 'SECONDS.', was: { sets: 3 } }), row(5, 'nobody'),
    ] }]);
    await show();
    await settled('Full body A');
    const block = (letter: string) => within(screen.getByTestId(`plan-block-${letter}`));
    expect(block('A').getByLabelText('Back squat, 3 sets of 10, 185 pounds, rest 2 minutes. Pause one second')).toHaveTextContent('Back squat3 \u00d7 10 \u00b7 185 lb \u00b7 rest 2:00Pause one second.');
    expect(block('B').getByLabelText('Plank, 3 sets of 60 seconds, no rest')).toHaveTextContent('Plank3 \u00d7 60 sec \u00b7 no rest');
    expect(block('C').getByLabelText('Pull-up + Push-up, Superset, 4 rounds')).toHaveTextContent('Pull-up + Push-upSuperset \u00b7 4 rounds');
    expect(block('C').getByLabelText('Pull-up, 3 sets of 8, rest 1 minute')).toHaveTextContent('Pull-up3 \u00d7 8 \u00b7 rest 1:00');
    expect(block('C').getByLabelText('Push-up, 4 sets of 10, rest 2 minutes. Changed, was 3 sets of 10')).toHaveTextContent('Push-up4 \u00d7 10 \u00b7 rest 2:00Changed for Jordan \u00b7 was 3 \u00d7 10');
    expect(StyleSheet.flatten(block('C').getByLabelText(/^Push-up/).props.style).borderLeftColor).toBe(colors.forest);
    expect(block('C').getByLabelText('Pull-up, 3 sets of 8, rest 1 minute').props.style).toBeFalsy();
    expect(block('D').getByText('Nobody')).toBeTruthy();
    expect(screen.queryByText(/REPS|SECONDS|0 lb/)).toBeNull();
  });
  it('names a change, an added and a taken-out exercise, and never guesses a name that comes late', async () => {
    server = () => week([{ ...TUE, removed: ['rdl', 'squat'], exercises: [
      row(1, 'legpress', { was: { exercise_external_id: 'old' } }), row(2, 'bench', { added: true }), row(3, 'squat'),
    ] }]);
    const view = await show();
    await settled('Full body A');
    expect(mockAsked).toEqual(expect.arrayContaining(['legpress', 'old', 'bench', 'squat', 'rdl']));
    expect(screen.getByText('Changed for Jordan')).toBeTruthy();
    expect(screen.getByText('Added for Jordan')).toBeTruthy();
    expect(screen.getByText('Taken out: Romanian deadlift')).toBeTruthy();
    mockNames = { ...mockNames, old: 'Hack squat' };
    await view.rerender(page());
    expect(screen.getByText('Changed for Jordan \u00b7 was Hack squat')).toBeTruthy();
  });
  it('a finished day says so, and which version was trained', async () => {
    server = () => week([{ ...MON, kept_earlier: true }, TUE]);
    await show({ day: '2026-10-12' });
    await settled('Upper body');
    expect(screen.getByTestId('plan-day-card')).toHaveTextContent("Done.Jordan's latest workouts are under Recent workouts.Jordan trained the version from before your change.");
    expect(screen.getByTestId('plan-block-A')).toBeTruthy();
    expect(chosen()).toEqual(['Monday 12, done, Upper body']);
  });
  it.each([
    ['done', { state: 'done' }, "Done.Jordan's latest workouts are under Recent workouts.", "Done.Your client's latest workouts are under Recent workouts."],
    ['left out', { state: 'left_out', can_change: false }, 'Jordan left this day out.', 'Your client left this day out.'],
    ['closed', { can_change: false }, 'This workout cannot be changed here.', 'This workout cannot be changed here.'],
    ['missed', { state: 'missed' }, null, null],
  ] as Array<[string, Partial<PlanDay>, string | null, string | null]>)('a %s day', async (_, more, named, nameless) => {
    server = () => week([{ ...TUE, ...more }]);
    for (const [clientName, words] of [['Jordan', named], ['jordan@example.com', nameless]] as const) {
      await show({ clientName, day: '2026-10-13' });
      await settled('Full body A');
      if (words) expect(screen.getByTestId('plan-day-card')).toHaveTextContent(words);
      else expect(screen.queryByTestId('plan-day-card')).toBeNull();
      expect(screen.getByTestId('plan-block-B')).toBeTruthy();
      expect(screen.queryByText(/@example/)).toBeNull();
      await cleanup();
    }
  });
  it('a day without a workout is a rest day; the days of the strip open', async () => {
    await show();
    await settled('Full body A');
    await press('Wednesday 14, rest day');
    await settled('Rest day');
    expect(screen.getByText('Wed, Oct 14')).toBeTruthy();
    expect(chosen()).toEqual(['Wednesday 14, rest day']);
    expect(screen.queryByTestId('plan-block-A')).toBeNull();
    await press('Thursday 15, planned, Lower body');
    await settled('Lower body');
    expect(get).toHaveBeenCalledTimes(1);
  });
  it('two and three workouts on one day: a list, one tap opens one, one more goes to another', async () => {
    const LEGS = day('legs', '2026-10-13', 'Leg day');
    server = () => week([TUE, PUSH, LEGS]);
    await show();
    await settled('Tuesday has 3 workouts.');
    expect(screen.getByLabelText('Push day, 1 exercise')).toBeTruthy();
    await press('Full body A, 2 exercises');
    await settled('Full body A');
    await press('Also on this day: Push day');
    await settled('Push day');
    expect(screen.getByLabelText('Also on this day: Full body A')).toBeTruthy();
    expect(screen.getByLabelText('Also on this day: Leg day')).toBeTruthy();
    expect(screen.queryByText('Strength foundations')).toBeNull();
    await press('Tuesday 13, today, 3 workouts');
    await settled('Tuesday has 3 workouts.');
  });
  it('a day with two workouts says which one is over, and nothing of an open one: in the list and under the open one, in sight and read aloud', async () => {
    server = () => week([{ ...TUE, ...DONE }, PUSH, day('legs', '2026-10-13', 'Leg day', { state: 'left_out', can_change: false })]);
    await show({ day: '2026-10-13' });
    await settled('Tuesday has 3 workouts.');
    for (const [name, words] of [['Full body A', '2 exercises, done'], ['Push day', '1 exercise'], ['Leg day', '2 exercises, left out']]) {
      expect(within(screen.getByLabelText(`${name}, ${words}`)).getByText(words)).toBeTruthy();
    }
    await press('Push day, 1 exercise');
    await settled('Push day');
    for (const words of ['Also on this day: Full body A, done', 'Also on this day: Leg day, left out']) expect(within(screen.getByLabelText(words)).getByText(words)).toBeTruthy();
    await press('Also on this day: Leg day, left out');
    await settled('Leg day');
    expect(within(screen.getByLabelText('Also on this day: Push day')).getByText('Also on this day: Push day')).toBeTruthy();
  });
  it('a tap on a day or on a workout shows it from its top', async () => {
    server = () => week([TUE, PUSH, THU]);
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await show({ day: '2026-10-15' });
    await settled('Lower body');
    for (const [label, title] of [['Tuesday 13, today, 2 workouts', 'Tuesday has 2 workouts.'], ['Push day, 1 exercise', 'Push day'], ['Also on this day: Full body A', 'Full body A']]) {
      scrollTo.mockClear();
      await press(label);
      await settled(title);
      expect(scrollTo.mock.calls).toEqual([[{ y: 0, animated: false }]]);
    }
  });
  it('opened for one workout of two: that one, at once', async () => {
    server = () => week([TUE, PUSH]);
    await show({ workoutId: 'push', day: '2026-10-13' });
    await settled('Push day');
    expect(calls()).toEqual([['/coach/clients/c1/plan-days', '2026-10-12']]);
    await cleanup();
    // Moved to a later week: the answer names its day, and that week is read.
    server = (_, asked) => (asked === '2026-10-19' ? NEXT : week([TUE], { ahead: [{ id: 'n1', day: '2026-10-20', program_id: 'p1', program_day: 1, keys: [] }] }));
    await show({ clientId: 'c3', workoutId: 'n1' });
    await waitFor(() => expect(chosen()).toEqual(['Tuesday 20, planned, Full body A']));
    expect(client.getQueryCache().getAll().every((q) => q.meta?.persist === false)).toBe(true);
  });
});

describe('reading', () => {
  const failed = () => waitFor(() => expect(screen.getByText('The plan did not load.')).toBeTruthy());
  it('the first read: quiet bars, Back works, no arrow and no day that nobody knows yet', async () => {
    server = () => new Promise(() => undefined);
    await show();
    expect(screen.getByText('Jordan Reyes')).toBeTruthy();
    expect(screen.getByLabelText('Loading')).toBeTruthy();
    expect(screen.queryAllByLabelText(/day \d/)).toEqual([]);
    expect(screen.queryAllByLabelText(/ week$/).length).toBe(0);
    await press('Back');
    expect(mockNav.goBack).toHaveBeenCalledTimes(1);
  });
  it('a failed first read says so and tries again', async () => {
    server = () => new Error('no signal');
    await show({ day: '2026-10-13' });
    await seconds(10);
    await failed();
    expect([screen.getByText('Oct 12 to 18'), screen.getByLabelText('Tuesday 13')]).toHaveLength(2);
    server = () => week([MON, TUE]);
    await press('Try again');
    await settled('Full body A');
  });
  it('an answer that is no week is a failed read; lists that are missing are empty', async () => {
    server = () => ({ days: [] });
    await show();
    await seconds(10);
    await failed();
    server = () => ({ week_start: '2026-10-12', today: '2026-10-13', days: [{ ...THU, name: null, exercises: null }, { ...TUE, exercises: null, removed: undefined, program: undefined }, { ...MON, day: null }] });
    await press('Try again');
    await settled('Full body A');
    expect(client.getQueryData<PlanWeek>(['coach-client-plan', 'c1', '2026-10-12'])?.days.map((d) => [d.day, d.name])).toEqual([['2026-10-13', 'Full body A'], ['2026-10-15', 'Workout']]); // in order
    server = () => ({ week_start: '2026-10-12', today: '2026-10-13' });
    await act(async () => { foreground.forEach((f) => f('active')); });
    await settled('Rest day');
  });
  it('an answer without its today is a failed read too', async () => {
    server = () => ({ week_start: '2026-10-12', days: [TUE] });
    await show();
    await seconds(10);
    await failed();
    expect(screen.queryByText('Full body A')).toBeNull();
  });
  it('a week that was seen shows at once and is read again behind it; a failure there says nothing', async () => {
    await show();
    await settled('Full body A');
    await cleanup();
    await seconds(20);
    server = () => new Error('no signal');
    for (const params of [{ day: '2026-10-13' }, {}]) {
      get.mockClear();
      await show(params);
      expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A');
      await seconds(10);
      expect(get).toHaveBeenCalledTimes(3); // the read and two more tries
      expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A');
      expect(screen.queryByText('The plan did not load.')).toBeNull();
      await cleanup();
    }
  });
  it('reads again on return, on opening the app and on a pull, one read at a time; the open day stays', async () => {
    await show();
    await settled('Full body A');
    // Trained meanwhile: the page stays on the day it opened with, and does not jump to the next open one.
    server = () => week([MON, { ...TUE, ...DONE }, THU]);
    await act(async () => { foreground.forEach((f) => f('active')); });
    await waitFor(() => expect(chosen()).toEqual(['Tuesday 13, today, done, Full body A']));
    get.mockClear();
    await press('Thursday 15, planned, Lower body');
    let done: (w: PlanWeek) => void = () => undefined;
    server = () => new Promise((r) => { done = r; });
    await act(async () => { mockFocus.forEach((f) => f()); foreground.forEach((f) => f('active')); });
    expect(calls()).toEqual([['/coach/clients/c1/plan-days', '2026-10-12']]);
    // A night later: another today, and the day has a new exercise.
    await act(async () => { done(week([MON, TUE, { ...THU, exercises: [row(9, 'legpress')] }], { today: '2026-10-19' })); });
    await waitFor(() => expect(screen.getByText('Leg press')).toBeTruthy());
    expect(screen.getByText('Thu, Oct 15')).toBeTruthy();
    expect(chosen()).toEqual(['Thursday 15, missed, Lower body']);
    expect(screen.getByText("Jordan's own copy")).toBeTruthy();
    server = () => week([MON, TUE, THU]);
    const pull = () => screen.getByTestId('plan-day-scroll').props.refreshControl as React.ReactElement<React.ComponentProps<typeof RefreshControl>>;
    expect(pull().props.refreshing).toBe(false);
    await act(async () => { pull().props.onRefresh?.(); });
    expect(get).toHaveBeenCalledTimes(2);
    await settled('Lower body');
  });
  it('access that ended closes the page: nothing of the client stays, in no week', async () => {
    await show();
    await settled('Full body A');
    await cleanup();
    await show({ day: '2026-10-20' });
    await waitFor(() => expect(screen.getByText('Week 4 of 6')).toBeTruthy());
    await cleanup();
    await show({ day: '2026-10-13' });
    server = () => refusal(403);
    get.mockClear();
    await act(async () => { foreground.forEach((f) => f('active')); });
    await failed();
    await seconds(10);
    expect(get).toHaveBeenCalledTimes(1); // a refusal is not asked again
    expect([screen.queryByText('Full body A'), screen.queryByText('Strength foundations')]).toEqual([null, null]);
    expect(client.getQueryCache().getAll().filter((q) => q.state.status === 'success')).toEqual([]);
    await cleanup();
    await show(); // opened again: not even for the moment until the next refusal
    expect(screen.queryByText('Full body A')).toBeNull();
  });
  it('another client: nothing of the one before is drawn, and nothing is written to the store of the phone', async () => {
    const view = await show();
    await settled('Full body A');
    server = () => new Promise(() => undefined);
    mockParams = { clientId: 'c2', clientName: 'Maya' };
    await view.rerender(page());
    expect(screen.getByText('Maya')).toBeTruthy();
    expect([screen.queryByText(/Jordan/), screen.queryByText('Full body A'), screen.queryByText('Week 3 of 6')]).toEqual([null, null, null]);
    expect(calls()[1]).toEqual(['/coach/clients/c2/plan-days', 'now']);
    expect(client.getQueryCache().getAll().every((q) => q.meta?.persist === false)).toBe(true);
  });
  it('opened again: the week shows at once, and the newest answer decides which day opens', async () => {
    await show();
    await settled('Full body A');
    await cleanup();
    await seconds(20);
    let done: (w: PlanWeek) => void = () => undefined;
    server = () => new Promise((r) => { done = r; });
    await show();
    expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A');
    expect(calls()[1][1]).toBe('now');
    await act(async () => { done({ ...NEXT, today: '2026-10-20' }); });
    await waitFor(() => expect(chosen()).toEqual(['Tuesday 20, today, Full body A']));
  });
});

// DECISION 7991572228 on #1166, point 1. This week was seen half a minute ago and is read again; no read ends here.
describe('a workout of a coming week, opened by its id', () => {
  it('a workout of a coming week, opened by its id: no other day is said while this week is read again', async () => {
    const more = { ahead: [{ id: 'late', day: '2026-10-22', program_id: 'p1', program_day: 2, keys: [] }], ahead_complete: true };
    server = () => week([MON, TUE, THU], more);
    await show(); await settled('Full body A'); await cleanup(); await seconds(30);
    server = () => new Promise(() => undefined);
    await show({ workoutId: 'late' }); await seconds(2);
    expect(screen.queryByText('Rest day')).toBeNull();
  });
  const late = async (params: Partial<ClientPlanParamList['ClientPlan']> = {}) => {
    server = () => week([MON, TUE, THU], { ahead: [{ ...AHEAD[0], id: 'late', day: '2026-10-22' }], ahead_complete: true });
    await show(); await settled('Full body A'); await cleanup(); await seconds(30);
    server = () => new Promise(() => undefined);
    get.mockClear();
    mockDrawn.length = 0;
    await show({ workoutId: 'late', ...params });
  };
  it('its own week is asked for at once; this week, not read to its end, is read again on the way back', async () => {
    await late();
    expect(calls().map(([, w]) => w)).toEqual(['now', '2026-10-19']);
    await press('Previous week');
    await settled('Full body A');
    expect(calls().map(([, w]) => w)).toEqual(['now', '2026-10-19', '2026-10-12']);
  });
  it.each([['alone', {}], ['with the day it stood on before', { day: '2026-10-13' }]])('no frame draws a day from the answer of another week, the first one neither: %s', async (_, params) => {
    await late(params);
    await seconds(2);
    expect(mockDrawn.filter(([monday, d]) => mondayOf(d) !== monday)).toEqual([]);
    const top = within(screen.getByTestId('plan-top'));
    expect([top.queryByText('Week 3 of 6'), !!top.getByTestId('plan-top-bars'), !!top.getByLabelText('Thursday 22')]).toEqual([null, true, true]);
    expect(screen.getByLabelText('Loading')).toBeTruthy();
  });
});

// DECISION 8020845719 on #1176, point 5: the client moved the workout since the phone last heard of it.
describe('a workout that moved into another week', () => {
  const at = (d: string) => ({ ahead: [{ ...AHEAD[0], id: 'late', day: d }], ahead_complete: true });
  const move = async (now: string) => {
    server = (_, asked) => (asked === '2026-10-19' ? week([day('late', '2026-10-22', 'Moved')], { week_start: asked, ...at('2026-10-22') }) : week([TUE], at('2026-10-22')));
    await show(); await settled('Full body A');
    await press('Next week'); await settled('Moved'); await cleanup(); await seconds(30);
    server = (_, asked) => {
      const monday = asked === 'now' ? '2026-10-12' : asked;
      return week([...(monday === '2026-10-12' ? [TUE] : []), ...(mondayOf(now) === monday ? [day('late', now, 'Moved')] : [])], { week_start: monday, ...at(now) });
    };
    get.mockClear();
    mockDrawn.length = 0;
  };
  it.each([
    ['on another day of that week', '2026-10-23', 'Fri, Oct 23'], ['this week', '2026-10-16', 'Fri, Oct 16'], ['a week later still', '2026-10-28', 'Wed, Oct 28'],
  ])('opens where it stands now, never on a rest day: %s', async (_, now, line) => {
    await move(now);
    for (const params of [{ workoutId: 'late' }, { workoutId: 'late', day: '2026-10-22' }]) {
      await show(params);
      await seconds(5);
      expect([screen.queryByText(line), screen.getByTestId('plan-day-title').props.children]).toEqual([expect.anything(), 'Moved']);
      const [monday, d] = mockDrawn[mockDrawn.length - 1];
      expect([monday, d]).toEqual([mondayOf(now), now]);
      await cleanup();
      await seconds(30);
    }
    expect(get.mock.calls.length).toBeLessThanOrEqual(8);
  });
  it('two answers that send each other on forever are not asked forever', async () => {
    server = (_, asked) => (asked === '2026-10-19' ? week([], { week_start: asked, ...at('2026-10-16') }) : week([TUE], at('2026-10-22')));
    await show({ workoutId: 'late' });
    await seconds(20);
    expect(get.mock.calls.length).toBeLessThanOrEqual(6);
    expect(screen.getByTestId('plan-day-title')).toBeTruthy();
  });
});

it('a very full week and a very long day are drawn whole', async () => {
  const days = Array.from({ length: 21 }, (_, i) => day(`d${i}`, `2026-10-${12 + (i % 7)}`, `Workout ${i}`));
  server = () => week([...days, day('long', '2026-10-13', 'Long', { exercises: Array.from({ length: 200 }, (_, i) => row(i + 1, 'squat')) })]);
  await show({ workoutId: 'long' });
  await settled('Long');
  expect(screen.getByLabelText('0 of 22 done')).toBeTruthy();
  expect(screen.getAllByTestId(/^plan-block-/)).toHaveLength(200);
  expect(screen.getByTestId('plan-block-200')).toBeTruthy();
});

describe('other weeks', () => {
  const next = () => screen.getByLabelText('Next week');
  /** A planned end in the week of Nov 2: the server names it in every answer. */
  const ENDS = { ahead: AHEAD, ahead_complete: true };
  /** Taps faster than the page can draw: all of them reach the same button. */
  const taps = (n: number, label: string) => act(async () => { const button = screen.getByLabelText(label); for (let i = 0; i < n; i += 1) await fireEvent.press(button); });

  it('goes forward to the week of the last planned day and back without an end', async () => {
    server = (_, asked) => (asked === 'now' ? week([MON, TUE], ENDS) : week([], { week_start: asked, ...ENDS }));
    await show();
    await settled('Full body A');
    for (const words of ['Oct 19 to 25', 'Oct 26 to Nov 1', 'Nov 2 to 8']) {
      expect(next().props.accessibilityState?.disabled).toBeFalsy();
      await press('Next week');
      await waitFor(() => expect(screen.getByText(words)).toBeTruthy());
      await settled('Rest day');
    }
    expect(next().props.accessibilityState.disabled).toBe(true);
    await press('Next week');
    expect(screen.getByText('Nov 2 to 8')).toBeTruthy();
    for (let i = 0; i < 5; i += 1) await press('Previous week');
    await waitFor(() => expect(screen.getByText('Sep 28 to Oct 4')).toBeTruthy());
  });
  it('ten quick taps: only the last week shows, whatever comes back first', async () => {
    const waiting: Record<string, (w: PlanWeek) => void> = {};
    server = (_, asked) => (asked === 'now' ? week([TUE], { ahead_complete: false }) : new Promise((done) => { waiting[asked] = done; }));
    await show();
    await settled('Full body A');
    for (let i = 0; i < 10; i += 1) await fireEvent.press(next());
    const last = '2026-12-21';
    await waitFor(() => expect(Object.keys(waiting)).toContain(last));
    await act(async () => {
      waiting[last](week([day('x', '2026-12-22', 'The last one')], { week_start: last }));
      for (const w of Object.keys(waiting)) if (w !== last) waiting[w](week([day(w, w, 'An earlier one')], { week_start: w }));
    });
    await settled('The last one');
    expect(chosen()).toEqual(['Tuesday 22, planned, The last one']);
  });
  it('ten taps before the page can draw count one by one and stop at the last planned week', async () => {
    server = (_, asked) => (asked === 'now' ? week([TUE], ENDS) : new Promise(() => undefined));
    await show();
    await settled('Full body A');
    await taps(2, 'Next week');
    await waitFor(() => expect(calls().map(([, w]) => w)).toEqual(['now', '2026-10-26']));
    await taps(10, 'Next week');
    await waitFor(() => expect(calls().pop()?.[1]).toBe('2026-11-02'));
    // The end is known while that week still loads.
    expect(screen.getByLabelText('Monday 2')).toBeTruthy();
    expect(screen.getByLabelText('Loading')).toBeTruthy();
    expect(next().props.accessibilityState.disabled).toBe(true);
    await taps(10, 'Previous week');
    await waitFor(() => expect(calls().pop()?.[1]).toBe('2026-08-24'));
  });
  it('opened past the last planned week: the way back stays open', async () => {
    server = (_, asked) => week([], { week_start: asked, ...ENDS });
    await show({ day: '2026-11-24' });
    await waitFor(() => expect(screen.getByText('Nov 23 to 29')).toBeTruthy());
    expect(next().props.accessibilityState.disabled).toBe(true);
    await press('Previous week');
    await waitFor(() => expect(screen.getByText('Nov 16 to 22')).toBeTruthy());
  });
  it('a slow week that lands after a second tap is not drawn', async () => {
    let slow: (w: PlanWeek) => void = () => undefined;
    server = (_, asked) => (asked === '2026-10-19' ? new Promise((done) => { slow = done; }) : week(asked === 'now' ? [TUE] : [day('x', '2026-10-28', 'The second')], { ...(asked !== 'now' && { week_start: asked }), ...ENDS }));
    await show();
    await settled('Full body A');
    await press('Next week');
    await press('Next week');
    await settled('The second');
    await act(async () => { slow(NEXT); });
    await seconds(2);
    expect(screen.getByTestId('plan-day-title')).toHaveTextContent('The second');
    expect(chosen()).toEqual(['Wednesday 28, planned, The second']);
    expect(screen.queryByText('Full body A')).toBeNull();
  });
  it('over the end of a year', async () => {
    server = (_, asked) => week([], { week_start: asked === 'now' ? '2026-12-21' : asked, today: '2026-12-23', ahead: [{ ...AHEAD[0], day: '2027-01-05' }], ahead_complete: true });
    await show();
    for (const words of ['Dec 28 to Jan 3', 'Jan 4 to 10']) {
      await waitFor(() => expect(next()).toBeTruthy());
      await press('Next week');
      await waitFor(() => expect(screen.getByText(words)).toBeTruthy());
    }
    expect(next().props.accessibilityState.disabled).toBe(true);
    expect(calls().map(([, w]) => w)).toEqual(['now', '2026-12-28', '2027-01-04']);
  });
  it('opens the first day that can be changed, at its top; what the page was opened for no longer counts', async () => {
    const before = [day('a', '2026-10-05', 'First', DONE), day('b', '2026-10-06', 'Second', { state: 'missed' }), day('c', '2026-10-08', 'Third', { state: 'missed' })];
    server = (_, asked) => (asked === '2026-10-05' ? week(before, { week_start: asked }) : week([MON, TUE, PUSH, THU]));
    const scrollTo = jest.spyOn(ScrollView.prototype, 'scrollTo').mockImplementation(() => undefined);
    await show({ workoutId: 'push', day: '2026-10-13' });
    await settled('Push day');
    scrollTo.mockClear();
    await press('Previous week');
    await settled('Second');
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 0, animated: false });
    await press('Next week');
    await settled('Tuesday has 2 workouts.');
  });
  it('back in this week today opens, also when Monday was missed; in every other week the first day that can be changed', async () => {
    const MISSED = day('mon', '2026-10-12', 'Upper body', { state: 'missed' });
    const other = [day('n0', '2026-10-19', 'Closed', { can_change: false }), day('n1', '2026-10-21', 'Full body B')];
    server = (_, asked) => (asked === '2026-10-19' ? week(other, { week_start: asked }) : week([MISSED, TUE, THU]));
    await show();
    await settled('Full body A');
    await press('Next week');
    await settled('Full body B');
    await press('Previous week');
    await settled('Full body A');
    expect(chosen()).toEqual(['Tuesday 13, today, Full body A']);
  });
  it('beside the arrows, on a small phone with large text, the number of weeks never stands alone on a line', async () => {
    await show();
    await settled('Full body A');
    expect(screen.getByText(/of\u00a06$/, { normalizer: (words) => words })).toBeTruthy();
  });
  it('a week that does not load says so; the arrows go on from there', async () => {
    server = (_, asked) => (asked === '2026-10-19' ? refusal(500) : week([MON, TUE], ENDS));
    await show();
    await settled('Full body A');
    await press('Next week');
    await seconds(10);
    expect(screen.getByText('The plan did not load.')).toBeTruthy();
    expect(screen.getByText('Oct 19 to 25')).toBeTruthy();
    expect(next()).toBeTruthy();
    await press('Previous week');
    await settled('Full body A');
  });
});
