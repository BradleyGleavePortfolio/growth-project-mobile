/**
 * PLAN-DAY-MOVE-M: a planned workout goes to another day, on the real page with its top, strip, exercise page and
 * navigator. Only the server, the names of the exercises and the signed-in coach are made up. The clock of the coach's
 * phone stands in another year: every day here is the client's.
 */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, ScrollView, Text } from 'react-native';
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

const row = (order: number, id: string): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false,
});
const day = (id: string, date: string, name: string, more: Partial<PlanDay> = {}): PlanDay => ({
  id, day: date, name, type: 'strength', program: { id: 'p', name: 'Strength foundations', week: 3, weeks: 6 }, program_day: 2, state: 'open', can_change: true, version: `${id}1`, note: null,
  kept_earlier: false, exercises: [row(1, 'squat'), row(2, 'bench')], removed: [], ...more,
});
const DONE = { state: 'done', can_change: false } as const;
const LEFT = { state: 'left_out', can_change: false } as const;
const MON = day('mon', '2026-10-12', 'Upper body', DONE);
const TUE = day('tue', '2026-10-13', 'Full body A');
const THU = day('thu', '2026-10-15', 'Push day');
const FRI = day('fri', '2026-10-16', 'Rowing', LEFT);
const NEXT = day('tue2', '2026-10-20', 'Full body B');
/** What the server has now: every day of the client, in whatever week it is asked for. */
let days: PlanDay[];
let can: string[];
let down: ((week: string) => unknown) | null;
const monday = (d: string) => new Date(Date.parse(d) - ((new Date(d).getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10);
const week = (start: string): PlanWeek => ({
  week_start: start, today: '2026-10-13', can, days: days.filter((d) => monday(d.day) === start), ahead_complete: true,
  ahead: days.filter((d) => d.state === 'open').map((d) => ({ id: d.id, day: d.day, program_id: 'p', program_day: 2, keys: ['squat', 'bench'] })),
});
const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const LOST = Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });
const [get, put, post] = [api.get, api.put, api.post] as jest.Mock[];
/** The server moves the workout as it is told to. */
const moves = async (_url: string, { id, to }: { id: string; to: string }) => {
  days = days.map((d) => (d.id === id ? { ...d, day: to, ...(d.state === 'left_out' && { state: 'open' as const, can_change: true }) } : d)).sort((a, b) => a.day.localeCompare(b.day));
  return { data: { moved: [{ id, day: to }], stayed: [] } };
};

let client: QueryClient;
let nav: ReturnType<typeof createNavigationContainerRef>;
let foreground: Array<(s: string) => void>;
const Stack = createNativeStackNavigator();
const Elsewhere = () => <Text>Elsewhere</Text>;
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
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
  await waitFor(() => screen.getByTestId('plan-day-title'));
};
const tap = (label: string | RegExp) => fireEvent.press(screen.getByLabelText(label));
const press = (props: { onClick: (e: object) => void }) => props.onClick({ stopPropagation: () => undefined });
const choose = () => tap('Move to another day');
/** Which day of the strip, Monday first. */
const strip = (i: number) => screen.getByTestId(`plan-day-${i}`);
const pick = (i: number) => fireEvent.press(strip(i));
const button = () => screen.queryByTestId('plan-move');
const go = async () => { await fireEvent.press(screen.getByTestId('plan-move')); await tick(); };
const choosing = () => screen.queryAllByText('Tap the new day.').length === 1;
const card = () => screen.queryByTestId('plan-send-card');
const spoken = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.flat();
const asked = () => post.mock.calls.map(([url, body, config]) => ({ url, body, key: config.headers['Idempotency-Key'] }));
const kept = () => client.getQueryCache().findAll({ queryKey: ['coach-client-plan', 'c1'] }).map((q) => q.queryKey[2]);
const later = () => { const it: { come: (a: unknown) => Promise<void> } = {} as never; const p = new Promise((yes) => { it.come = (a) => act(async () => yes(a)); }); return Object.assign(it, { p }); };
const more = async () => { await tap(/^Back squat, 3 sets of/); await tap('Increase reps'); await fireEvent.press(screen.getByTestId('plan-exercise-done')); };

const NO_NOTICE = 'Jordan gets no notice of this.';
const NOT_SAVED = 'That did not save. Check your connection, then try again.';
const TAKEN = 'Thursday already has Push day. Jordan will have two workouts that day.';

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  mockCoach = { id: 'sam', name: 'Sam Carter' };
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } }); // as the app's own
  can = ['save', 'later', 'undo', 'move'];
  days = [MON, TUE, THU, FRI, NEXT];
  down = null;
  get.mockReset().mockImplementation(async (_url: string, config?: { params?: { week?: string } }) => {
    const start = monday(config?.params?.week ?? '2026-10-13');
    await down?.(start);
    return { data: week(start) };
  });
  put.mockReset();
  post.mockReset().mockImplementation(moves);
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  foreground = [];
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_, cb) => { foreground.push(cb as never); return { remove: () => { foreground = foreground.filter((f) => f !== cb); } } as never; });
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('the row "Move to another day"', () => {
  it.each<[string, PlanDay, string[], boolean, boolean]>([
    ['open', TUE, ['save', 'move'], true, false], ['missed', { ...TUE, state: 'missed' }, ['save', 'move'], true, false], ['left out', { ...TUE, ...LEFT }, ['save', 'move'], true, true],
    ['finished', { ...TUE, ...DONE }, ['save', 'move'], false, false], ['open, on a server that cannot', TUE, ['save', 'later', 'undo'], false, false], ['left out, on a server that cannot', { ...TUE, ...LEFT }, ['save'], false, false],
  ])('%s', async (_, d, able, row_, line) => {
    days = [d];
    can = able;
    await show({ day: d.day });
    expect([!!screen.queryByLabelText('Move to another day'), screen.queryAllByText('Move it to put it back on the plan.').length === 1]).toEqual([row_, line]);
  });
  it('with an unsent change it asks first; discarded, the workout as the client has it moves', async () => {
    await show();
    await more();
    for (const answer of ['Keep editing', 'Discard changes']) {
      await choose();
      const [title, , buttons] = (Alert.alert as jest.Mock).mock.calls.pop();
      expect([title, choosing()]).toEqual(['Discard changes?', false]);
      await act(async () => buttons.find((b: { text: string }) => b.text === answer).onPress());
      await tick(1_000);
    }
    expect([choosing(), screen.queryAllByText('3 \u00d7 10').length, screen.queryByTestId('plan-send')]).toEqual([true, 2, null]);
    await tap('Back');
    expect([choosing(), (Alert.alert as jest.Mock).mock.calls.length]).toEqual([false, 0]); // the change is gone, so nobody is asked again
  });
});

describe('the whole way', () => {
  it('the row, the new day, the button: one request, and the page stands on the workout on its new day', async () => {
    await show();
    await tap('Next week');
    await tap('Previous week');
    await choose();
    expect([choosing(), screen.queryAllByText('Strength foundations \u00b7 Week 3 of 6').length, screen.queryByTestId('plan-ring'), button(), spoken().pop()]).toEqual([true, 1, null, null, 'Tap the new day.']);
    expect(['plan-note-open', 'plan-day-card'].map((id) => screen.queryByTestId(id))).toEqual([null, null]);
    expect(['Add exercise', 'Move to another day', 'Undo last change'].map((l) => screen.queryByLabelText(l))).toEqual([null, null, null]);
    expect(screen.getByLabelText(/^Back squat, 3 sets of/).props.accessibilityRole).not.toBe('button');
    await pick(2);
    expect([strip(2).props.accessibilityState.selected, strip(1).props.accessibilityState.selected, card()]).toEqual([true, false, null]);
    expect(button()).toHaveTextContent('Move to Wednesday');
    expect(button()?.props.accessibilityLabel).toBe('Move to Wednesday, Oct 14');
    await go();
    expect(asked()).toEqual([{ url: '/coach/clients/c1/plan-days/move', body: { id: 'tue', from: '2026-10-13', to: '2026-10-14' }, key: expect.stringMatching(/^[0-9a-f-]{36}$/) }]);
    expect([choosing(), button(), screen.queryAllByText('Wed, Oct 14').length, spoken().pop(), kept()]).toEqual([false, null, 1, NO_NOTICE, ['2026-10-12']]);
    expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A');
    expect(card()).toHaveTextContent(NO_NOTICE);
    expect(HapticService.success).toHaveBeenCalledTimes(1);
  });
  it('there, back and there again: with its answer a request is over, so each one has a key of its own', async () => {
    await show();
    for (const i of [2, 1, 2]) { await choose(); await pick(i); await go(); }
    expect(asked().map(({ body }) => `${body.from} ${body.to}`)).toEqual(['2026-10-13 2026-10-14', '2026-10-14 2026-10-13', '2026-10-13 2026-10-14']);
    expect(new Set(asked().map(({ key }) => key)).size).toBe(3);
  });
  it('into another week, over the last planned one: the page goes along, and the week it left is read anew', async () => {
    await show({ clientName: '' });
    await choose();
    await tap('Next week');
    expect(screen.queryAllByText('Move to another day \u00b7 Oct 19 to 25').length).toBe(1);
    await tap('Next week');
    await tick();
    await pick(6);
    expect(button()).toHaveTextContent('Move to Sun, Nov 1');
    await go();
    expect([asked()[0].body.to, screen.queryAllByText('Sun, Nov 1').length, kept()]).toEqual(['2026-11-01', 1, ['2026-10-26']]);
    expect(get.mock.calls.filter(([, config]) => config.params.week === '2026-10-26').length).toBe(2); // for the strip and after the move, not once more for the page
    expect(card()).toHaveTextContent('Your client gets no notice of this.');
    await tap('Previous week');
    await tap('Previous week');
    await tick();
    expect(strip(1).props.accessibilityLabel).toBe('Tuesday 13, today, rest day');
  });
  it.each<[string, () => unknown, string]>([
    ['it stood there already, by the client\'s hand: the same words', () => ({ data: { moved: [], stayed: [] } }), 'Wed, Oct 14'],
    ['the client moves it on in the same moment: the page goes to where it stands', () => { days = days.map((d) => (d.id === 'tue' ? { ...d, day: '2026-10-17' } : d)); return { data: { moved: [{ id: 'tue', day: '2026-10-14' }], stayed: [] } }; }, 'Sat, Oct 17'],
  ])('%s', async (_, answer, stands) => {
    await show();
    await choose();
    await pick(2);
    post.mockImplementationOnce(async (url, body) => { await moves(url, body); return answer(); });
    await go();
    expect([choosing(), screen.queryAllByText(stands).length]).toEqual([false, 1]);
    expect(card()).toHaveTextContent(NO_NOTICE);
  });
  it('one of two on a day: the other one is not in sight while the day is chosen, and stays where it is', async () => {
    days = [TUE, day('core', '2026-10-13', 'Core')];
    await show({ workoutId: 'tue' });
    expect(screen.queryAllByLabelText('Also on this day: Core').length).toBe(1);
    await choose();
    expect(screen.queryAllByLabelText('Also on this day: Core').length).toBe(0);
    await pick(2);
    await go();
    expect([asked()[0].body.id, strip(1).props.accessibilityLabel]).toEqual(['tue', 'Tuesday 13, today, Core']);
  });
  it('one that the client left out can go back on its own day', async () => {
    await show({ day: '2026-10-16' });
    await choose();
    expect(screen.queryAllByText('Move it to put it back on the plan.').length).toBe(0);
    await pick(4);
    await go();
    expect([asked()[0].body, screen.queryByTestId('plan-day-card')]).toEqual([{ id: 'fri', from: '2026-10-16', to: '2026-10-16' }, null]);
  });
});

describe('the strip', () => {
  const off = () => [0, 1, 2, 3, 4, 5, 6].filter((i) => strip(i).props.accessibilityState.disabled);
  it('days before today and the own day are off and say so; every day says its date; the arrows end at this week and a year on', async () => {
    await show();
    await choose();
    expect(off()).toEqual([0, 1]);
    expect([1, 3, 4].map((i) => strip(i).props.accessibilityLabel)).toEqual(['Tuesday, Oct 13, today, Full body A', 'Thursday, Oct 15, planned, Push day', 'Friday, Oct 16, left out, Rowing']);
    await pick(1);
    expect(button()).toBeNull();
    const arrow = (way: string) => screen.getByLabelText(`${way} week`).props.accessibilityState?.disabled === true;
    expect([arrow('Previous'), arrow('Next')]).toEqual([true, false]);
    for (let i = 0; i < 52; i += 1) await tap('Next week');
    await tick();
    expect([screen.queryAllByText('Move to another day \u00b7 Oct 11 to 17').length, off(), arrow('Previous'), arrow('Next')]).toEqual([1, [3, 4, 5, 6], false, true]);
  });
  it('for a workout of a week that is over it begins at this week', async () => {
    days = [day('old', '2026-10-06', 'Full body A', { state: 'missed' }), ...days];
    await show({ day: '2026-10-06' });
    await choose();
    await tick();
    expect([screen.queryAllByText('Move to another day \u00b7 This week').length, off()]).toEqual([1, [0]]);
    await pick(1);
    expect(button()).toHaveTextContent('Move to Tue, Oct 13');
    await go();
    expect(asked()[0].body).toEqual({ id: 'old', from: '2026-10-06', to: '2026-10-13' });
    expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A');
    expect(screen.queryAllByLabelText('Also on this day: Full body A').length).toBe(1);
  });
  it('a day that is taken: the page says so once it is tapped, and no longer after another day', async () => {
    const toTop = jest.spyOn(ScrollView.prototype as unknown as { scrollTo: (to: object) => void }, 'scrollTo');
    await show();
    await choose();
    await pick(3);
    expect(card()).toHaveTextContent(TAKEN);
    expect([spoken().pop(), toTop.mock.calls.length > 0]).toEqual([TAKEN, true]);
    await pick(4); // left out there
    expect(card()).toBeNull();
  });
  it('a week that does not load says so where it is seen, with Try again; no day of it can be tapped', async () => {
    await show();
    await choose();
    down = () => { throw refusal(400); };
    await tap('Next week');
    await tick();
    expect([screen.queryAllByText('The plan did not load.').length, screen.queryByTestId('plan-day-2'), choosing()]).toEqual([1, null, true]);
    down = null;
    await tap('Try again');
    await tick();
    await pick(1);
    expect(card()).toHaveTextContent('Tuesday already has Full body B. Jordan will have two workouts that day.');
  });
});

describe('refused, or no answer', () => {
  it.each<[string, unknown, () => PlanDay[], string, RegExp]>([
    ['moved by the client', refusal(409, 'day_changed'), () => [MON, THU, { ...TUE, day: '2026-10-17' }], 'This day was changed somewhere else a moment ago. Here it is now. Make your change again.', /^Sat, Oct 17$/],
    ['finished', refusal(409, 'day_done'), () => [MON, { ...TUE, ...DONE }, THU], 'Jordan has finished this workout, so it stays as it was.', /Tue, Oct 13$/],
    ['gone', refusal(404), () => [MON, THU], "Full body A is no longer on Jordan's plan.", /Tue, Oct 13$/],
  ])('%s: the week is read again, the line stands, the choosing is over', async (_, error, now, line, date) => {
    await show();
    await choose();
    await tap('Next week');
    await tap('Previous week');
    await pick(2);
    days = now();
    post.mockRejectedValueOnce(error);
    await go();
    expect([choosing(), screen.queryAllByText(date).length, spoken().pop(), kept()]).toEqual([false, 1, line, ['2026-10-12']]);
    expect(card()).toHaveTextContent(line);
  });
  it('no answer: the day stays picked, the same day is the same request, another day a new one', async () => {
    await show();
    await choose();
    await pick(3);
    post.mockRejectedValueOnce(LOST).mockResolvedValueOnce({ data: '' }).mockRejectedValueOnce(refusal(500)).mockRejectedValueOnce(LOST);
    for (let i = 0; i < 2; i += 1) {
      await go();
      expect(button()).toHaveTextContent('Move to Thursday');
      expect(card()).toHaveTextContent(`${NOT_SAVED} ${TAKEN}`);
      expect(spoken().pop()).toBe(NOT_SAVED);
    }
    await pick(2);
    expect(card()).toBeNull();
    await go();
    await pick(3);
    await go();
    const [one, two, three, four] = asked().map((a) => a.key);
    expect([two, four, three === one]).toEqual([one, one, false]);
  });
  it('an answer without its days is no answer: the day stays picked, and nothing is called moved', async () => {
    post.mockResolvedValueOnce({ data: {} });
    await show();
    await choose();
    await pick(2);
    await go();
    expect([choosing(), !!button(), spoken().includes(NO_NOTICE)]).toEqual([true, true, false]);
    expect(card()).toHaveTextContent(NOT_SAVED);
  });

  it('no answer, though it had moved, then another day: it goes there with the next tap, and nobody else is named', async () => {
    await show();
    await choose();
    await pick(2);
    post.mockImplementationOnce(async (url, body) => { await moves(url, body); throw LOST; }).mockRejectedValueOnce(refusal(409, 'day_changed'));
    await go();
    await pick(5);
    await go();
    expect([choosing(), off(2)]).toEqual([true, true]);
    expect(card()).toHaveTextContent(NOT_SAVED);
    await go();
    expect(asked()[2].body).toEqual({ id: 'tue', from: '2026-10-14', to: '2026-10-17' });
    expect(card()).toHaveTextContent(NO_NOTICE);
  });
  const off = (i: number) => strip(i).props.accessibilityState.disabled === true;
  it('no answer, though it had moved, then Back: the page goes to where the workout stands now', async () => {
    await show();
    await choose();
    await pick(2);
    post.mockImplementationOnce(async (url, body) => { await moves(url, body); throw LOST; });
    await go();
    await tap('Back');
    expect([choosing(), screen.queryAllByText('Wed, Oct 14').length]).toEqual([false, 1]);
  });
  /** The client's day ends: the server names the next one, or a later one, with every week. */
  const itIs = (today: string) => get.mockImplementation(async (_url: string, config?: { params?: { week?: string } }) => ({ data: { ...week(monday(config?.params?.week ?? today)), today } }));
  const OVER = 'Tuesday is already over for Jordan. Tap another day.';
  it('the day is over meanwhile: the page says that, nothing of the connection, and the next day goes', async () => {
    await show();
    await tap('Thursday 15, planned, Push day');
    await choose();
    await pick(1);
    post.mockRejectedValueOnce(refusal(400));
    itIs('2026-10-14');
    await go();
    expect([off(1), button(), choosing(), spoken().pop(), spoken().includes(NOT_SAVED)]).toEqual([true, null, true, OVER, false]);
    expect(card()).toHaveTextContent(OVER);
    await pick(2);
    expect(card()).toBeNull();
    await go();
    expect(asked()[1].body).toEqual({ id: 'thu', from: '2026-10-15', to: '2026-10-14' });
  });
  it('the page stood open while the day ended: it says so before a tap, and an arrow takes the line away', async () => {
    await show();
    await tap('Thursday 15, planned, Push day');
    await choose();
    await pick(1);
    await tick(6_000);
    itIs('2026-10-14');
    await act(async () => foreground.forEach((f) => { f('background'); f('active'); }));
    await tick();
    expect([button(), spoken().pop(), post.mock.calls.length]).toEqual([null, OVER, 0]);
    expect(card()).toHaveTextContent(OVER);
    await tap('Next week');
    expect(card()).toBeNull();
  });
  it('no answer, and then the day is over: only that is said', async () => {
    await show();
    await tap('Thursday 15, planned, Push day');
    await choose();
    await pick(1);
    itIs('2026-10-14');
    post.mockRejectedValueOnce(LOST);
    await go();
    await tick();
    expect(card()).toHaveTextContent(OVER);
  });
  it('a workout of a later week: the day that ended since the page was read is off in the client\'s own week', async () => {
    await show({ day: '2026-10-20' });
    await choose();
    itIs('2026-10-14');
    await tap('Previous week');
    await tick();
    expect([off(1), off(2)]).toEqual([true, false]);
  });
  it('the week ended with the day: the strip goes on to the client\'s new week, and one arrow is one week from there', async () => {
    days = [day('sun', '2026-10-18', 'Long run'), NEXT];
    await show({ day: '2026-10-18' });
    await choose();
    await pick(5);
    post.mockRejectedValueOnce(refusal(400));
    itIs('2026-10-19');
    await go();
    await tick();
    expect([screen.queryAllByText('Move to another day \u00b7 This week').length, off(0), card()?.props.testID]).toEqual([1, false, 'plan-send-card']);
    expect(card()).toHaveTextContent('Saturday is already over for Jordan. Tap another day.');
    await tap('Next week');
    expect(screen.queryAllByText('Move to another day \u00b7 Oct 26 to Nov 1').length).toBe(1);
  });
  it('refused, but the week does not load: the day stays picked; then the client moves it there, and the page does not take that for its own tap', async () => {
    await show();
    await choose();
    await pick(2);
    post.mockRejectedValueOnce(refusal(409, 'day_changed')).mockRejectedValueOnce(refusal(409, 'day_changed'));
    down = () => { throw refusal(500); };
    await go();
    expect([choosing(), !!button()]).toEqual([true, true]);
    expect(card()).toHaveTextContent(NOT_SAVED);
    down = null;
    days = [MON, { ...TUE, day: '2026-10-14' }, THU];
    await tick(6_000);
    await pick(5);
    await go();
    expect([choosing(), screen.queryAllByText('Wed, Oct 14').length]).toEqual([false, 1]);
    expect(card()).toHaveTextContent('This day was changed somewhere else a moment ago. Here it is now. Make your change again.');
  });
  it('the client is not the coach\'s any more: nothing of the plan stays in sight', async () => {
    await show();
    await choose();
    await pick(2);
    post.mockRejectedValue(refusal(403));
    down = () => { throw refusal(403); };
    await go();
    expect([screen.queryByTestId('plan-day-title'), choosing(), screen.queryAllByText('The plan did not load.').length, spoken().includes(NOT_SAVED)]).toEqual([null, false, 1, false]);
  });
  it('the same, met by an arrow while choosing', async () => {
    await show();
    await choose();
    down = () => { throw refusal(403); };
    await tap('Next week');
    await tick();
    await tick(); // the page reads its own week again
    expect([screen.queryByTestId('plan-day-title'), choosing()]).toEqual([null, false]);
  });
  it('it moved but the week does not load: the old day does not stand under those words', async () => {
    await show();
    await choose();
    await pick(2);
    down = () => { throw refusal(400); };
    await go();
    expect([screen.queryByTestId('plan-day-title'), choosing(), spoken().pop()]).toEqual([null, false, NO_NOTICE]);
    down = null;
    await tap('Try again');
    await tick();
    expect(screen.getByTestId('plan-day-title')).toHaveTextContent('Full body A');
    expect(card()).toHaveTextContent(NO_NOTICE);
  });
});

describe('leaving the choosing', () => {
  it.each<[string, () => Promise<unknown>]>([
    ['Back', async () => tap('Back')],
    ['the swipe', () => act(async () => { nav.dispatch(StackActions.pop()); })],
  ])('%s leaves it and not the page, without a question; the next one leaves the page', async (_, back) => {
    await show();
    await choose();
    await pick(2);
    await back();
    expect([choosing(), button(), screen.queryAllByText(/Tue, Oct 13$/).length, !!screen.queryByLabelText('Move to another day')]).toEqual([false, null, 1, true]);
    await back();
    await tick(1_000);
    expect([screen.queryByTestId('plan-day-title'), post.mock.calls.length, (Alert.alert as jest.Mock).mock.calls.length]).toEqual([null, 0, 0]);
  });
  it.each<[string, () => Promise<unknown>]>([
    ['another client', () => act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never))],
    ['another sign-in', () => act(async () => { mockCoach = { id: 'kim', name: 'Kim Park' }; authEvents.emit('login'); })],
    ['a page that comes over this one', async () => { await act(async () => { nav.dispatch(StackActions.push('Clients')); }); await act(async () => { nav.dispatch(StackActions.pop()); }); }],
  ])('%s ends it', async (_, leave) => {
    await show();
    await choose();
    await leave();
    await tick(1_000);
    expect([choosing(), !!screen.queryByLabelText('Move to another day')]).toEqual([false, true]);
  });
});

describe('two things in one moment', () => {
  it('two taps on the button are one request, and nothing else can be tapped while it runs', async () => {
    const it = later();
    await show();
    await choose();
    await pick(2);
    post.mockReturnValue(it.p);
    await act(async () => { const { props } = button()!; press(props as never); press(props as never); press(strip(5).props as never); });
    await tap('Back');
    await tap('Next week');
    expect([post.mock.calls.length, choosing(), strip(2).props.accessibilityState.selected, strip(5).props.accessibilityState]).toEqual([1, true, true, { selected: false, disabled: true }]);
    await it.come(await moves('', { id: 'tue', to: '2026-10-14' }));
    await tick();
    expect(card()).toHaveTextContent(NO_NOTICE);
  });
  it.each<[string, () => Promise<unknown>, boolean, string]>([
    ['its answer still takes the page to the new day', () => moves('', { id: 'tue', to: '2026-10-14' }), false, NO_NOTICE],
    ['without an answer the day is still picked, and the page says why', () => Promise.reject(LOST), true, NOT_SAVED],
  ])('a page that comes over this one while the request runs: %s', async (_, answer, still, words) => {
    const it = later();
    await show();
    await choose();
    await pick(2);
    post.mockImplementationOnce(() => it.p.then(answer));
    await fireEvent.press(button()!);
    await act(async () => { nav.dispatch(StackActions.push('Clients')); });
    await it.come(null);
    await tick();
    await act(async () => { nav.dispatch(StackActions.pop()); });
    await tick(1_000);
    expect([choosing(), !!button(), screen.queryAllByText('Wed, Oct 14').length]).toEqual([still, still, still ? 0 : 1]);
    expect(card()).toHaveTextContent(words);
  });
  it('a day and an arrow: what is picked is always in sight', async () => {
    await show();
    await choose();
    await act(async () => { const both = [strip(2).props, screen.getByLabelText('Next week').props]; for (const p of both) press(p as never); });
    await tick();
    expect([screen.queryAllByText('Move to another day \u00b7 Oct 19 to 25').length, button()]).toEqual([1, null]);
  });
  it('an answer after the coach has left says nothing, and no old week is left', async () => {
    const it = later();
    await show();
    await choose();
    await pick(2);
    post.mockReturnValue(it.p);
    await fireEvent.press(button()!);
    await act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never));
    await it.come(await moves('', { id: 'tue', to: '2026-10-14' }));
    await tick();
    expect([card(), spoken().includes(NO_NOTICE), kept()]).toEqual([null, false, []]);
  });
  it('a change that was sent before: its arrow goes from the moved workout and stays on the others', async () => {
    const send = async (d: PlanDay) => { put.mockResolvedValueOnce({ data: { change_id: d.id, day: d, changed: [d.id], stayed: [] } }); await more(); await fireEvent.press(screen.getByTestId('plan-send')); await tick(); };
    await show();
    await send(TUE);
    await tap('Thursday 15, planned, Push day');
    await send(THU);
    await choose();
    expect(screen.queryByLabelText('Undo last change')).toBeNull();
    await pick(5);
    await go();
    expect(screen.queryByLabelText('Undo last change')).toBeNull();
    await tap('Tuesday 13, today, Full body A');
    expect(screen.queryByLabelText('Undo last change')).not.toBeNull();
  });
});

const textOf = (p: Part | string): string => (typeof p === 'string' ? p : (p.children ?? []).map(textOf).join(''));
it.each([['Jordan Reyes', 'Push day'], ['Christopher Montgomery-Fairweather', 'Lower body strength and conditioning']])('on every phone and with every size of text the top, the card and the button stand whole: %s', async (clientName, name) => {
  days = [TUE, day('next', '2026-10-29', name)];
  const looks = () => {
    const seen: string[] = [];
    for (const width of [320, 375, 390]) for (const fontScale of [1, 1.3, 2]) {
      const all = onPhone([screen.getByTestId('plan-day') as unknown as Part], { width, height: 760, fontScale }); // the tabs stand under the page
      const at = (key: string, v: string) => all.find((p) => p.part.props[key] === v);
      const inside = (box: (typeof all)[number], i = all.indexOf(box)) => all.slice(i + 1).filter((p) => p.x >= box.x - 0.5 && p.y >= box.y && p.y < box.y + box.height && p.part.type === 'Text' && /\w/.test(textOf(p.part)));
      for (const id of ['plan-top', 'plan-send-card', 'plan-move']) {
        const box = at('testID', id);
        if (!box) continue;
        for (const w of inside(box)) {
          expect([id, textOf(w.part), w.x + w.width <= box.x + box.width + 0.5, w.y + w.height <= box.y + box.height + 1]).toEqual([id, textOf(w.part), true, true]);
          seen.push(textOf(w.part));
        }
      }
      for (const [k, v] of [['accessibilityLabel', 'Previous week'], ['accessibilityLabel', 'Next week'], ['accessibilityLabel', 'Move to another day'], ['testID', 'plan-move']]) {
        const box = at(k, v);
        if (box) expect([v, box.height >= 44, box.width >= 44, box.x >= 0, box.x + box.width <= width, box.y + box.height <= 760 || v === 'Move to another day']).toEqual([v, true, true, true, true, true]);
      }
    }
    return seen;
  };
  await show({ clientName });
  looks(); // the row under the exercises
  await choose();
  for (let i = 0; i < 2; i += 1) await tap('Next week');
  await tick();
  await pick(3);
  expect(looks()).toEqual(expect.arrayContaining(['Tap the new day.', 'Move to Thu, Oct 29', 'Move to another day \u00b7 Oct 26 to Nov 1']));
  expect(card()).toHaveTextContent(`Thursday already has ${name}. ${clientName.split(' ')[0]} will have two workouts that day.`);
}, 240_000);
