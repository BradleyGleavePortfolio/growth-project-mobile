/** Attack tests of the LS seat on PLAN-DAY-UNDO-M: the real page against a pretend server that keeps the rules of plan-days.service.ts. */
import React from 'react';
import { AccessibilityInfo, Alert, AppState, Text } from 'react-native';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { NavigationContainer, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import api from '../../../../services/api';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import { authEvents } from '../../../../utils/authEvents';
import ClientPlanScreen from '../ClientPlanScreen';
import type { PlanDay, PlanRow, PlanWeek, SaveBody } from '../planTypes';
import { mondayOf } from '../planWeek';

let mockCoach: { id: string; name: string } | null;
jest.mock('../../../../services/api', () => ({ __esModule: true, default: { get: jest.fn(), put: jest.fn(), post: jest.fn() } }));
jest.mock('../../../../hooks/useExerciseNames', () => ({ ...jest.requireActual('../../../../hooks/useExerciseNames'), useExerciseNames: () => ({ names: { squat: 'Back squat', bench: 'Bench press' }, loading: false, bodyWeight: {} }) }));
jest.mock('../../../../lib/userCache', () => ({ readUserCache: async () => mockCoach, onUserCacheChange: () => () => undefined }));

/** One planned workout as the server keeps it: `last` is its latest change, `keys` every change it knows. */
interface Kept { id: string; date: string; name: string; pd: number; reps: number; n: number; keys: string[]; last: { id: string; before: number } | null; state: 'open' | 'done' | 'left_out' }
const TODAY = '2026-10-13';
let days: Kept[];
let can: string[];
const the = (id: string) => days.find((d) => d.id === id) as Kept;
const version = (d: Kept) => `${d.id}-${d.n}`;
const row = (order: number, id: string, more: Partial<PlanRow> = {}): PlanRow => ({
  order, exercise_external_id: id, key: id, sets: 3, reps_or_duration_seconds: 5, unit: 'reps', weight_lbs: null, rest_seconds: 120,
  superset_group_id: null, notes: null, alternatives: 0, was: null, added: false, ...more,
});
const shown = (d: Kept): PlanDay => ({
  id: d.id, day: d.date, name: d.name, type: 'strength', program: { id: 'p', name: 'Strength foundations', week: 3, weeks: 6 }, program_day: d.pd,
  state: d.state, can_change: d.state === 'open', version: version(d), note: null, kept_earlier: false, removed: [],
  exercises: [row(d.n * 2 + 1, 'squat', { reps_or_duration_seconds: d.reps, was: d.reps === 10 ? null : { reps_or_duration_seconds: 10 } }), row(d.n * 2 + 2, 'bench')],
});
const weekOf = (asked: string): PlanWeek => ({
  week_start: mondayOf(asked), today: TODAY, can, ahead_complete: true,
  days: days.filter((d) => mondayOf(d.date) === mondayOf(asked)).map(shown),
  ahead: days.filter((d) => d.state === 'open' && d.date >= TODAY).sort((a, b) => a.date.localeCompare(b.date)).map((d) => ({ id: d.id, day: d.date, program_id: 'p', program_day: d.pd, keys: ['squat', 'bench'] })),
});
const refusal = (status: number, code?: string) => Object.assign(new Error('refused'), { response: { status, data: { code } } });
const LOST = () => Object.assign(new Error('timeout of 30000ms exceeded'), { code: 'ECONNABORTED' });
const write = (d: Kept, reps: number, key: string) => { d.last = { id: key, before: d.reps }; d.reps = reps; d.n += 1; d.keys.push(key); };
/** plan-days.service.ts, saveDay: the key first, then finished, left out, another version. */
const save = (id: string, body: SaveBody, key: string) => {
  const d = the(id);
  if (!d) throw refusal(404);
  const also = body.also ?? [];
  const answer = (changed: string[]) => ({ data: { change_id: key, day: shown(d), changed, stayed: also.filter((x) => !changed.includes(x)) } });
  if (d.keys.includes(key)) return answer([id, ...also.filter((x) => the(x)?.keys.includes(key))]);
  if (d.state === 'done') throw refusal(409, 'day_done');
  if (d.state === 'left_out') throw refusal(409, 'day_left_out');
  if (version(d) !== body.version) throw refusal(409, 'day_changed');
  const [before, reps] = [d.reps, body.exercises?.[0].reps_or_duration_seconds ?? d.reps];
  const fits = also.filter((x) => the(x)?.state === 'open' && the(x).reps === before);
  for (const x of [id, ...fits]) write(the(x), reps, key);
  return answer([id, ...fits]);
};
/** plan-days.service.ts, undo: only while that change is the latest one, never a finished or left out day. */
const takeBack = ({ change_id, ids }: { change_id: string; ids: string[] }, key: string) => {
  const known = ids.filter((x) => the(x)?.keys.includes(key));
  const back = known.length ? known : ids.filter((x) => the(x)?.state === 'open' && the(x).last?.id === change_id);
  if (!known.length) for (const x of back) write(the(x), (the(x).last as { before: number }).before, key);
  return { data: { back, stayed: ids.filter((x) => !back.includes(x)) } };
};
/** What happens to the next write: 'before' it never arrives, 'after' it is done and the answer is lost. */
let faults: Array<'before' | 'after' | null>;
const through = async <T,>(work: () => T): Promise<T> => {
  const fault = faults.shift() ?? null;
  if (fault === 'before') throw LOST();
  const it = work();
  if (fault === 'after') throw LOST();
  return it;
};

const [get, put, post] = [api.get, api.put, api.post] as jest.Mock[];
let client: QueryClient;
let nav: ReturnType<typeof createNavigationContainerRef>;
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
const reps = (n: number) => screen.queryAllByText(`3 \u00d7 ${n}`).length;
const card = () => screen.queryByTestId('plan-send-card');
const spoken = () => (AccessibilityInfo.announceForAccessibility as jest.Mock).mock.calls.flat();
const tick = (ms = 100) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
const undo = async () => { await tap('Undo last change'); await tick(); };
const step = async (times = 1) => {
  await tap(/^Back squat, 3 sets of/);
  for (let i = 0; i < times; i += 1) await tap('Increase reps');
  await fireEvent.press(screen.getByTestId('plan-exercise-done'));
};
const pick = (kind: 'day' | 'program' | 'exercise') => fireEvent.press(screen.getByTestId(`plan-days-${kind}`));
const send = async () => { await fireEvent.press(screen.getByTestId('plan-send')); await tick(); };
const undone = () => post.mock.calls.map(([, body, config]) => ({ ...body, key: config.headers['Idempotency-Key'] }));
const openTue = async () => { await tap(/^Tuesday 13/); await tick(); };
const openThu = async () => { await tap(/^Thursday 15/); await tick(); };
const now = (...ids: string[]) => ids.map((id) => the(id).reps);
const hold = () => { let come: (fail?: boolean) => Promise<void> = async () => undefined; const p = new Promise<void>((yes, no) => { come = (fail) => act(async () => { if (fail) no(LOST()); else yes(); }); }); return { p, come: (fail?: boolean) => come(fail) }; };

const BACK = 'Your change is taken back.';
const NOT_SAVED = 'That did not save. Check your connection, then try again.';

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2031-02-03T04:05:06Z') });
  mockCoach = { id: 'sam', name: 'Sam Carter' };
  client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 2 } } });
  can = ['save', 'later', 'undo'];
  faults = [];
  const kept = (id: string, date: string, name: string, pd: number): Kept => ({ id, date, name, pd, reps: 10, n: 0, keys: [], last: null, state: 'open' });
  days = [kept('tue', '2026-10-13', 'Full body A', 2), kept('thu', '2026-10-15', 'Lower body', 4), kept('tue2', '2026-10-20', 'Full body A', 2), kept('thu2', '2026-10-22', 'Lower body', 4), kept('tue3', '2026-10-27', 'Full body A', 2), kept('tue4', '2026-11-03', 'Full body A', 2)];
  get.mockReset().mockImplementation(async (_url: string, config?: { params?: { week?: string } }) => ({ data: weekOf(config?.params?.week ?? TODAY) }));
  put.mockReset().mockImplementation((url: string, body: SaveBody, config) => through(() => save(url.split('/').pop() as string, body, config.headers['Idempotency-Key'])));
  post.mockReset().mockImplementation((_url: string, body, config) => through(() => takeBack(body, config.headers['Idempotency-Key'])));
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => undefined);
  jest.spyOn(HapticService, 'success').mockResolvedValue(undefined);
  jest.spyOn(AppState, 'addEventListener').mockImplementation(() => ({ remove: () => undefined }) as never);
});
afterEach(async () => { await cleanup(); client.clear(); jest.useRealTimers(); jest.restoreAllMocks(); });

describe('holds', () => {
  it('H1 a finished day and a day another change reached since stay, the others go back, and the page counts them', async () => {
    await show();
    await step();
    await pick('program');
    await send();
    expect(now('tue', 'tue2', 'tue3', 'tue4', 'thu', 'thu2')).toEqual([11, 11, 11, 11, 10, 10]);
    the('tue3').state = 'done';
    write(the('tue4'), 7, 'other');
    await undo();
    expect([now('tue', 'tue2', 'tue3', 'tue4'), reps(10), reps(11)]).toEqual([[10, 10, 11, 7], 1, 0]);
    expect(card()).toHaveTextContent(`${BACK} 2 stay as they were.`);
  });
  it('H2 a change of another workout stays with its own arrow: before, during and after the undo of this one', async () => {
    await show();
    await openThu();
    await titled('Lower body');
    await step(2);
    await send();
    await openTue();
    await step();
    await send(); // reaches Tuesday alone
    const [thursday, tuesday] = put.mock.calls.map(([, , config]) => config.headers['Idempotency-Key']);
    await undo();
    expect([undone().map((u) => [u.change_id, u.ids]), now('tue', 'thu')]).toEqual([[[tuesday, ['tue']]], [10, 12]]);
    expect(arrow()).toBeNull();
    await openThu();
    expect(arrow()).not.toBeNull(); // that change can still go back
    await undo();
    expect([undone()[1].change_id, undone()[1].ids, now('tue', 'thu')]).toEqual([thursday, ['thu'], [10, 10]]);
  });
  it('H3 two taps in one moment with one unsent step take that step alone: nothing sent goes back', async () => {
    await show();
    await step();
    await send();
    await step();
    await act(async () => { const { onClick } = arrow()!.props; for (let i = 0; i < 2; i += 1) onClick({ stopPropagation: () => undefined }); });
    await tick();
    expect([post.mock.calls.length, now('tue'), reps(11)]).toEqual([0, [11], 1]);
  });
  it('H4 an undo that was done and whose answer was lost, then a new change: the arrow takes the new one, with a key of its own', async () => {
    await show();
    await step();
    await send();
    faults = ['after'];
    await undo();
    expect([card()?.props.testID, now('tue'), reps(10)]).toEqual(['plan-send-card', [10], 1]);
    await step(3);
    await send();
    expect(now('tue')).toEqual([13]);
    await undo();
    const [one, two] = undone();
    expect([one.change_id === two.change_id, one.key === two.key, now('tue')]).toEqual([false, false, [10]]);
    expect(card()).toHaveTextContent(BACK);
  });
  it('H5 two workouts on one day: the arrow stands on the one that was changed and takes that one back', async () => {
    days.splice(1, 0, { ...the('tue'), id: 'push', name: 'Push day', pd: 3, keys: [] });
    await show({ day: '2026-10-13', workoutId: 'tue' });
    await step();
    await send();
    expect(arrow()).not.toBeNull();
    await tap(/^Also on this day: Push day/);
    await titled('Push day');
    expect(arrow()).toBeNull();
    await tap(/^Also on this day: Full body A/);
    await titled('Full body A');
    await undo();
    expect([undone()[0].ids, now('tue', 'push')]).toEqual([['tue'], [10, 10]]);
  });
  it('H6 another client opens while the week is read after the answer: nothing is said there', async () => {
    await show();
    await step();
    await send();
    const it = hold();
    get.mockImplementationOnce(async () => { await it.p; return { data: weekOf(TODAY) }; });
    await undo();
    await act(async () => nav.setParams({ clientId: 'c2', clientName: 'Riley Stone' } as never));
    await tick();
    await it.come();
    await tick();
    expect([card(), arrow(), spoken().includes(BACK)]).toEqual([null, null, false]);
  });
  it('H7 signed out and in again as the same coach: gone', async () => {
    await show();
    await step();
    await send();
    expect(arrow()).not.toBeNull();
    await act(async () => { authEvents.emit('logout'); });
    expect(arrow()).toBeNull();
    await act(async () => { authEvents.emit('login'); });
    await tick();
    expect(arrow()).toBeNull();
  });
  it('H8 no answer to a save is one request: only a refusal as changed is followed by a question', async () => {
    await show();
    await step();
    await pick('program');
    faults = ['before'];
    await send();
    await pick('day');
    faults = ['before'];
    await send();
    expect(put.mock.calls.length).toBe(2);
    await send();
    expect([put.mock.calls.length, now('tue', 'tue2')]).toEqual([3, [11, 10]]);
  });
  it('H9 the server of today, which can only save: no arrow, one request each tap, the page as before', async () => {
    can = ['save'];
    await show();
    await step();
    faults = ['after'];
    await send();
    expect(card()).toHaveTextContent(NOT_SAVED);
    await step();
    await send();
    expect(card()).toHaveTextContent('This day was changed somewhere else a moment ago. Here it is now. Make your change again.');
    await step();
    await send();
    expect([put.mock.calls.length, post.mock.calls.length, arrow()]).toEqual([3, 0, null]);
  });

  /** Random taps, lost answers, finished days and changes from elsewhere. */
  it.each([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])('H10 random walk %i: only the newest known change of the open workout is asked back, with one key, and the page shows what the server has', async (seed) => {
    let s = seed * 7919;
    const dice = (n: number) => { s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff; return (s >> 8) % n; };
    const known: Array<{ id: string; changed: string[] }> = [];
    put.mockImplementation(async (url: string, body: SaveBody, config) => {
      const it = await through(() => save(url.split('/').pop() as string, body, config.headers['Idempotency-Key']));
      if (it.data.changed.length) known.push({ id: it.data.change_id, changed: it.data.changed });
      return it;
    });
    const keys: Record<string, string> = {};
    let open = 'tue';
    let checked = 0;
    post.mockImplementation(async (_url: string, body: { change_id: string; ids: string[] }, config) => {
      const key = config.headers['Idempotency-Key'];
      const newest = [...known].reverse().find((k) => k.changed.includes(open));
      expect([body.change_id, body.ids]).toEqual([newest?.id, newest?.changed]);
      expect(keys[body.change_id] ??= key).toBe(key);
      const done = days.filter((d) => d.state === 'done').map((d) => [d.id, d.reps]);
      const it = await through(() => takeBack(body, key));
      expect(days.filter((d) => d.state === 'done').map((d) => [d.id, d.reps])).toEqual(done);
      checked += 1;
      return it;
    });
    await show();
    for (let i = 0; i < 16; i += 1) {
      const lose = dice(4);
      faults = lose === 0 ? ['after'] : lose === 1 ? ['before'] : [];
      const what = dice(8);
      let acted = false;
      if (what < 3 && the(open).state === 'open' && screen.queryByLabelText('Add exercise')) {
        if (!screen.queryByTestId('plan-send')) await step(1 + dice(2));
        const choice = (['day', 'program', 'exercise'] as const)[dice(3)];
        if (screen.queryByTestId(`plan-days-${choice}`)) await pick(choice);
        if (screen.queryByTestId('plan-send')) { await send(); acted = true; }
      } else if (what < 6 && arrow()) { await undo(); acted = true; }
      else if (what === 6 && !screen.queryByTestId('plan-send')) { if (open === 'tue') { await openThu(); open = 'thu'; } else { await openTue(); open = 'tue'; } }
      else if (what === 7) { const d = days[dice(days.length)]; if (d.state === 'open') { if (dice(3)) write(d, 20 + i, `other-${i}`); else if (!['tue', 'thu'].includes(d.id)) d.state = 'done'; } }
      await tick(6_000);
      if (acted && card() && !screen.queryByTestId('plan-send')) expect([seed, i, reps(the(open).reps)]).toEqual([seed, i, 1]);
    }
    expect(known.length).toBeGreaterThan(0);
    void checked;
  }, 120_000);
});

describe('finds', () => {
  it('F1 while the arrow\'s request runs the page waits as it does while Send runs: Back does not leave, and a lost answer is told', async () => {
    await show();
    await step();
    const save1 = hold();
    put.mockImplementationOnce(async (url: string, body: SaveBody, config) => { await save1.p; return save('tue', body, config.headers['Idempotency-Key']); });
    await send();
    await tap('Back');
    await act(async () => nav.dispatch(StackActions.popToTop()));
    expect(screen.queryByText('Elsewhere')).toBeNull(); // Send holds the page: so it is on main
    await save1.come();
    await tick();
    const it = hold();
    post.mockImplementationOnce(() => it.p);
    await undo();
    await tap('Back');
    await tick();
    await it.come(true); // the signal was gone: the client still has the change
    await tick();
    expect(now('tue')).toEqual([11]);
    expect([spoken().includes(NOT_SAVED), screen.queryByTestId('plan-day-title')?.props.testID]).toEqual([true, 'plan-day-title']);
  });
  it('F2 the workout was moved into another week and finished there: it is not said to be off the plan', async () => {
    await show();
    await tap('Next week');
    await titled('Full body A');
    await tick();
    await step();
    await send();
    Object.assign(the('tue2'), { date: '2026-10-14', state: 'done' });
    await undo();
    expect(now('tue2')).toEqual([11]);
    expect(card()).not.toHaveTextContent(/no longer on Jordan's plan/);
  });
  it('F3 the lost first tap went to 3 later days, the second asks for 5: what is still to do is said', async () => {
    await show();
    await step();
    await pick('program');
    faults = ['after'];
    await send();
    await pick('exercise');
    await send();
    expect(now('tue', 'tue2', 'thu', 'thu2')).toEqual([11, 11, 10, 10]);
    expect(card()).toHaveTextContent(/Make your change again\./);
  });
  it('F4 two lost taps with a new start between them: the arrow is for the newer one, which stands', async () => {
    await show();
    await step();
    await pick('program');
    faults = ['after'];
    await send();
    await undo(); // the step goes, by hand; the day is read as it is now
    expect(reps(11)).toBe(1);
    await step();
    await pick('program');
    faults = ['after'];
    await send();
    await pick('day');
    await send();
    expect(now('tue', 'tue2')).toEqual([12, 12]);
    await undo();
    expect([now('tue', 'tue2'), undone()[0].change_id === the('tue').keys[1]]).toEqual([[11, 11], true]);
  });
  it('F5 (named 1 by the builder) the lost first tap changed 3 later days, then the client finished this one: the second tap says so', async () => {
    await show();
    await step();
    await pick('program');
    faults = ['after'];
    await send();
    the('tue').state = 'done';
    await pick('day');
    await send();
    expect(now('tue2', 'tue3', 'tue4')).toEqual([11, 11, 11]);
    expect(card()).toHaveTextContent(/later ones/);
    expect(arrow()).not.toBeNull();
  });
  it('F6 (named 2 by the builder) a lost save that is set back by hand: the 3 later days that were changed can go back', async () => {
    await show();
    await step();
    await pick('program');
    faults = ['after'];
    await send();
    await undo(); // the step, by hand
    expect([now('tue', 'tue2', 'tue3', 'tue4'), reps(11), card()]).toEqual([[11, 11, 11, 11], 1, null]);
    expect(arrow()).not.toBeNull();
  });
  it('F7 nothing went back from 4 days, 3 of them changed since: the page says how many stay', async () => {
    await show();
    await step();
    await pick('program');
    await send();
    await openThu();
    await step(2);
    the('tue2').reps = 10; the('tue3').reps = 10; the('tue4').reps = 10; // so that the next change fits them in this small server
    await pick('exercise');
    await send();
    expect(the('tue4').last?.id).toBe(the('thu').last?.id);
    await openTue();
    the('tue').state = 'done';
    await undo();
    expect([undone()[0].ids, spoken().pop()]).toEqual([['tue', 'tue2', 'tue3', 'tue4'], expect.stringMatching(/stay as they were/)]);
  });
});
