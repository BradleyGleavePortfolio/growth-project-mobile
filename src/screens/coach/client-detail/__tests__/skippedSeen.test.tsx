/**
 * SKIPPED-SEEN-M: "skip, so a coach can tell something was assigned and not done". A finished workout in the client's file
 * says what the coach assigned and the client did not do. The real tab and the real Timeline line over the file's real
 * reads, with the server's answer in its shapes: `not_done` on the workout, else the planned day's saved finish
 * (`completion_payload` with each row's number), else only the sets the server kept as asked beside each logged exercise.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, render, waitFor, within } from '@testing-library/react-native';
import { exerciseLibraryApi } from '../../../../api/exerciseLibraryApi';
import { coachApi } from '../../../../services/api';
import { onPhone, type Part, type Placed } from '../../../../testSupport/phoneScreen';
import { layout } from '../../../../theme/tokens';
import { notDoneReader } from '../../../../utils/workout/notDone';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { WorkoutsTab } from '../WorkoutsTab';
import { makeStyles } from '../styles';
import { useClientDetailData } from '../useClientDetailData';

jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({
  colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors,
  semanticColors: jest.requireActual('../../../../theme/tokens').lightTokens,
}) }));
jest.mock('../../../../services/api', () => ({ coachApi: { getClientSummary: jest.fn(), getClientTimeline: jest.fn() } }));
jest.mock('../../../../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: jest.fn() } }));
jest.mock('../../../../services/commandCenterApi', () => ({ commandCenterApi: {} }));
jest.mock('../../../../store/coachStore', () => ({
  useCoachStore: { getState: () => ({ clients: [{ id: 'client-a', status: 'active' }], loadError: null, loadClients: jest.fn() }) },
}));
let mockWindow = { width: 412, height: 915, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));

type Extra = Record<string, unknown>;
type Set = 'completed' | 'skipped';
/** What the client did of the coach's day of 8 exercises, 3 sets each: 6 of them, the squat 2 of 3. Plank and Calf Raise not. */
const NAMES = ['Back Squat', 'Bench Press', 'Cable Row', 'Leg Curl', 'Plank', 'Lunge', 'Overhead Press', 'Calf Raise'];
const DONE = [2, 3, 3, 3, 0, 3, 3, 0];

/** One logged exercise. `order` null: one the client added or swapped in. */
const lift = (name: string, order: number | null, sets: number, extra: Extra = {}) => ({
  id: `set-${name}`, exercise_name: name, sets_completed: sets, weight_per_set: Array(sets).fill(35), reps_per_set: Array(sets).fill(10),
  notes: '', plan_assignment_id: order === null ? null : 'd', plan_order: order, asked_sets: null, ...extra,
});
/** One exercise as the phone saves it at Finish. */
const saved = (exerciseName: string, sets: Set[], extra: Extra = {}) => ({
  exerciseName, workoutPlanExerciseId: null,
  sets: sets.map((status, i) => ({ set_index: i + 1, status, actual_reps: 10, actual_weight_lbs: 35 })), ...extra,
});
const some = (done: number, all: number): Set[] => Array.from({ length: all }, (_, i) => (i < done ? 'completed' : 'skipped'));
const workout = (id: string, exercises: unknown[], extra: Extra = {}) => ({
  id, workout_name: 'Lower A', date: '2026-12-21T00:00:00.000Z', created_at: '2026-12-21T18:00:00.000Z', duration_minutes: 43,
  notes: '', post_rpe: null, post_notes: null, exercises, ...extra,
});
const day = (exercises: unknown, extra: Extra = {}) => ({ id: 'd', workout_plan_id: 'plan', completion_payload: { exercises }, ...extra });
const missing = (plan_order: number, done_sets: number, exercise_external_id = 'seed:core-001', asked_sets = 3) => (
  { plan_order, exercise_external_id, asked_sets, done_sets });

const LOGGED = NAMES.flatMap((name, i) => (DONE[i] ? [lift(name, i + 1, DONE[i])] : []));
const PAYLOAD = NAMES.map((name, i) => saved(name, some(DONE[i], 3), { plan_order: i + 1, asked_sets: 3 }));
const FROM_SERVER = [missing(1, 2, 'seed:legs-001'), missing(5, 0, 'seed:core-001'), missing(8, 0, 'seed:bw-087')];

const read = coachApi.getClientSummary as jest.Mock;
const timeline = coachApi.getClientTimeline as jest.Mock;
const getById = exerciseLibraryApi.getById as jest.Mock;
function ClientFile() {
  const { workoutSessions, loadData } = useClientDetailData('client-a', testColors, 'coach-a');
  useEffect(() => { void loadData(); }, [loadData]);
  return (
    <View style={{ flex: 1, paddingHorizontal: layout.gutter }}>
      <WorkoutsTab colors={testColors} styles={makeStyles(testColors)} clientName="Jordan Reyes" workoutSessions={workoutSessions} />
    </View>
  );
}
const clients: QueryClient[] = [];
/** `names`: the page has the app's query client, as it has in the app. Without it a name must stand in the answer itself. */
const openFile = async (recent_workouts: unknown[], recent_assignments: unknown[] = [], names = false) => {
  read.mockResolvedValue({ data: { client_name: 'Jordan Reyes', recent_workouts, recent_assignments } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  clients.push(client);
  const v = await render(names ? <QueryClientProvider client={client}><ClientFile /></QueryClientProvider> : <ClientFile />);
  await waitFor(() => expect(v.queryAllByText('Volume (lb)')).toHaveLength(recent_workouts.length));
  return v;
};
type Opened = Awaited<ReturnType<typeof openFile>>;
const say = (node: { children: unknown[] }): string => node.children.map((c) => (typeof c === 'string' ? c : say(c as never))).join('');
/** Every word of one workout's card, in its order, from the numbers on. */
const card = (v: Opened, id = 'w') => within(v.getByTestId(`coach-session-${id}`)).getAllByText(/[\s\S]/).map((t) => say(t as never)).slice(3);
const line = (sets: number) => Array(sets).fill('35 lb x 10').join(', ');
const EIGHT = [
  '6 of 8', 'Exercises', '17 of 24', 'Sets', '5,950', 'Volume (lb)',
  'Back Squat', `2 of 3 sets · ${line(2)}`,
  ...['Bench Press', 'Cable Row', 'Leg Curl', 'Lunge', 'Overhead Press'].flatMap((name) => [name, `3 sets · ${line(3)}`]),
];
const SKIPPED = ['Plank', '3 sets', 'Skipped', 'Calf Raise', '3 sets', 'Skipped'];

beforeEach(() => {
  jest.clearAllMocks();
  mockWindow = { width: 412, height: 915, scale: 2, fontScale: 1 };
  getById.mockImplementation((id: string) => Promise.reject(Object.assign(new Error(id), { response: { status: 404 } })));
});
afterEach(() => { clients.splice(0).forEach((c) => c.clear()); });

describe('6 of 8 exercises done, one of them 2 of 3', () => {
  it('from the saved finish of the planned day: the two skipped ones after the done ones, in the plan\'s order', async () => {
    const v = await openFile([workout('w', LOGGED)], [day([...PAYLOAD].reverse())]);
    expect(card(v)).toEqual([...EIGHT, ...SKIPPED]);
    expect(getById).not.toHaveBeenCalled();
  });

  it('from the server\'s own list: the same card, with the names the app has for the ids', async () => {
    const v = await openFile([workout('w', LOGGED, { not_done: [...FROM_SERVER].reverse() })], [], true);
    await waitFor(() => expect(card(v)).toEqual([...EIGHT, 'Plank', '3 sets', 'Skipped', 'Bodyweight Calf Raise', '3 sets', 'Skipped']));
  });

  it('the server\'s list beside a saved finish: the name the client saw, and nothing is asked for', async () => {
    const v = await openFile([workout('w', LOGGED, { not_done: FROM_SERVER })], [day(PAYLOAD)]);
    expect(card(v)).toEqual([...EIGHT, ...SKIPPED]);
  });

  it('a skipped exercise is read as one sentence', async () => {
    const v = await openFile([workout('w', LOGGED)], [day(PAYLOAD)]);
    expect(v.getByLabelText('Plank, skipped, 3 sets').props.accessible).toBe(true);
    expect(v.getByLabelText('Calf Raise, skipped, 3 sets')).toBeTruthy();
  });

  it('one set asked reads "1 set"', async () => {
    const v = await openFile([workout('w', [lift('Row', 1, 3)], { not_done: [missing(2, 0, 'seed:core-001', 1)] })], [], true);
    await waitFor(() => expect(card(v).slice(-3)).toEqual(['Plank', '1 set', 'Skipped']));
    expect(card(v).slice(0, 4)).toEqual(['1 of 2', 'Exercises', '3 of 4', 'Sets']);
  });
});

describe('who is asked first', () => {
  const ALL_DONE = NAMES.map((name, i) => lift(name, i + 1, 3));
  const plain = ['8', 'Exercises', '24', 'Sets', '8,400', 'Volume (lb)', ...NAMES.flatMap((name) => [name, `3 sets · ${line(3)}`])];

  it('all done: the numbers stand alone, from the server\'s empty list as from the saved finish', async () => {
    const full = NAMES.map((name, i) => saved(name, some(3, 3), { plan_order: i + 1, asked_sets: 3 }));
    const v = await openFile([workout('w', ALL_DONE, { not_done: [] }), workout('x', ALL_DONE)], [day(full)]);
    expect(card(v, 'w')).toEqual(plain);
    expect(card(v, 'x')).toEqual(plain);
  });

  it('the server\'s empty list wins over a saved finish that says otherwise, and over the asked sets', async () => {
    const v = await openFile([workout('w', LOGGED.map((e) => ({ ...e, asked_sets: 5 })), { not_done: [] })], [day(PAYLOAD)]);
    expect(card(v)).toEqual(['6', 'Exercises', '17', 'Sets', '5,950', 'Volume (lb)', 'Back Squat', `2 sets · ${line(2)}`, ...EIGHT.slice(8)]);
  });

  it('the server\'s "not known" ends the search too', async () => {
    const v = await openFile([workout('w', LOGGED.map((e) => ({ ...e, asked_sets: 5 })), { not_done: null })], [day(PAYLOAD)]);
    expect(card(v)).toEqual(['6', 'Exercises', '17', 'Sets', '5,950', 'Volume (lb)', 'Back Squat', `2 sets · ${line(2)}`, ...EIGHT.slice(8)]);
  });
});

describe('a part of an exercise', () => {
  const squat = (extra: Extra = {}) => lift('Back Squat', 1, 2, extra);
  const OLD = [saved('Back Squat', some(2, 3))]; // the finish as phones save it today: no number of the row

  it('one set removed: "2 of 3 sets", and the number above says it', async () => {
    const v = await openFile([workout('w', [squat()])], [day([saved('Back Squat', some(2, 3), { plan_order: 1, asked_sets: 3 })])]);
    expect(card(v)).toEqual(['1', 'Exercises', '2 of 3', 'Sets', '700', 'Volume (lb)', 'Back Squat', `2 of 3 sets · ${line(2)}`]);
  });

  it('from the asked sets of the live server alone: the line says it, the numbers claim nothing about the rest of the day', async () => {
    const v = await openFile([workout('w', [squat({ asked_sets: 3 }), lift('Row', 2, 3, { asked_sets: 3 })])], [day(OLD)]);
    expect(card(v)).toEqual(['2', 'Exercises', '5', 'Sets', '1,750', 'Volume (lb)', 'Back Squat', `2 of 3 sets · ${line(2)}`, 'Row', `3 sets · ${line(3)}`]);
  });

  it('from the asked sets alone, with an exercise that has no plan row (it may be a swap): as today', async () => {
    const v = await openFile([workout('w', [squat({ asked_sets: 3 }), lift('Leg Press', null, 1)])], [day(OLD)]);
    expect(card(v)).toEqual(['2', 'Exercises', '3', 'Sets', '1,050', 'Volume (lb)', 'Back Squat', `2 sets · ${line(2)}`, 'Leg Press', `1 set · ${line(1)}`]);
  });

  it('a set the client added and left open: never more than the coach asked for', async () => {
    const v = await openFile([workout('w', [lift('Back Squat', 1, 3)])], [day([saved('Back Squat', some(3, 4), { plan_order: 1, asked_sets: 3 })])]);
    expect(card(v)).toEqual(['1', 'Exercises', '3', 'Sets', '1,050', 'Volume (lb)', 'Back Squat', `3 sets · ${line(3)}`]);
  });

  it('more sets than the coach asked for: as today', async () => {
    const v = await openFile([workout('w', [lift('Back Squat', 1, 4, { asked_sets: 3 })])], [day([saved('Back Squat', some(4, 4), { plan_order: 1, asked_sets: 3 })])]);
    expect(card(v)).toEqual(['1', 'Exercises', '4', 'Sets', '1,400', 'Volume (lb)', 'Back Squat', `4 sets · ${line(4)}`]);
  });

  it('two workouts of one planned day: neither calls skipped what the other one holds', async () => {
    const rows = [saved('Back Squat', some(1, 3), { plan_order: 1, asked_sets: 3 }), saved('Row', some(0, 3), { plan_order: 2, asked_sets: 3 }),
      saved('Plank', some(0, 3), { plan_order: 3, asked_sets: 3 })];
    const v = await openFile([workout('am', [lift('Back Squat', 1, 1)]), workout('pm', [lift('Back Squat', 1, 1), lift('Row', 2, 3)])], [day(rows)]);
    expect(card(v, 'am')).toEqual(['1 of 2', 'Exercises', '1 of 5', 'Sets', '350', 'Volume (lb)', 'Back Squat', `1 set · ${line(1)}`, 'Plank', '3 sets', 'Skipped']);
    expect(card(v, 'pm').slice(6)).toEqual(['Back Squat', `1 set · ${line(1)}`, 'Row', `3 sets · ${line(3)}`, 'Plank', '3 sets', 'Skipped']);
  });

  it('two workouts of one planned day, from the asked sets alone: each line reads as today', async () => {
    const v = await openFile([workout('am', [lift('Back Squat', 1, 1, { asked_sets: 3 })]), workout('pm', [squat({ asked_sets: 3 })])]);
    expect([card(v, 'am').pop(), card(v, 'pm').pop()]).toEqual([`1 set · ${line(1)}`, `2 sets · ${line(2)}`]);
  });
});

describe('swapped and added', () => {
  it('swapped after one set, one left: the old line reads as today, the number says one set is missing, the new one says what it replaced', async () => {
    const v = await openFile([workout('w', [lift('Back Squat', 1, 1), lift('Leg Press', null, 1)])], [day([
      saved('Back Squat', some(1, 1), { plan_order: 1, asked_sets: 3 }), saved('Leg Press', some(1, 2), { instead_of: 1 }),
    ])]);
    expect(card(v)).toEqual(['2', 'Exercises', '2 of 3', 'Sets', '700', 'Volume (lb)', 'Back Squat', `1 set · ${line(1)}`, 'Leg Press', 'In place of Back Squat', `1 set · ${line(1)}`]);
  });

  it.each<[string, Extra]>([['with the asked sets', { asked_sets: 3 }], ['without them', {}]])(
    'swapped before a set and done, %s: the old one is not called skipped', async (_case, extra) => {
      const v = await openFile([workout('w', [lift('Leg Press', null, 3), lift('Row', 2, 3)])], [day([
        saved('Leg Press', some(3, 3), { instead_of: 1, ...extra }), saved('Row', some(3, 3), { plan_order: 2, asked_sets: 3 }),
      ])]);
      expect(card(v)).toEqual(['2', 'Exercises', '6', 'Sets', '2,100', 'Volume (lb)', 'Leg Press', `3 sets · ${line(3)}`, 'Row', `3 sets · ${line(3)}`]);
    });

  it('swapped, and it can not be told how many sets the coach asked for: as today', async () => {
    const v = await openFile([workout('w', [lift('Leg Press', null, 2), lift('Row', 2, 3)])], [day([
      saved('Leg Press', some(2, 4), { instead_of: 1 }), saved('Row', some(3, 3), { plan_order: 2, asked_sets: 3 }), saved('Plank', some(0, 3), { plan_order: 3, asked_sets: 3 }),
    ])]);
    expect(card(v)).toEqual(['2', 'Exercises', '5', 'Sets', '1,750', 'Volume (lb)', 'Leg Press', `2 sets · ${line(2)}`, 'Row', `3 sets · ${line(3)}`]);
  });

  it('an added exercise is not skipped, done or not, and a done one raises both numbers by one', async () => {
    const v = await openFile([workout('w', [...LOGGED, lift('Farmer Carry', null, 1)])], [day([...PAYLOAD, saved('Farmer Carry', some(1, 1)), saved('Sit Up', some(0, 3))])]);
    expect(card(v)).toEqual(['7 of 9', 'Exercises', '18 of 25', 'Sets', '6,300', 'Volume (lb)', ...EIGHT.slice(6), 'Farmer Carry', `1 set · ${line(1)}`, ...SKIPPED]);
  });
});

describe('which exercise of the coach a swap replaced', () => {
  const SQUAT = 'seed:legs-001';
  const PRESS = 'seed:legs-004';
  const swap = (done_exercise_external_id: string | null = PRESS, exercise_external_id = SQUAT, plan_order = 1) => ({ plan_order, exercise_external_id, done_exercise_external_id });
  const row = lift('Row', 2, 3);
  const press = lift('Leg Press', null, 3);
  const plain = ['Leg Press', `3 sets · ${line(3)}`, 'Row', `3 sets · ${line(3)}`];
  const told = (old: string) => ['Leg Press', `In place of ${old}`, ...plain.slice(1)];
  const inSave = (name = 'Leg Press', extra: Extra = {}) => saved(name, some(3, 3), { instead_of: 1, ...extra });
  const rowSaved = saved('Row', some(3, 3), { plan_order: 2, asked_sets: 3 });
  const lines = async (extra: Extra, exercises: unknown[] = [press, row], days: unknown[] = []) => {
    const v = await openFile([workout('w', exercises, extra)], days, true);
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20); }); });
    return card(v).slice(6);
  };

  it('from the server\'s own list, swapped before a set: one line, and it is not called skipped', async () => {
    expect(await lines({ not_done: [], swapped: [swap()] })).toEqual(told('Back Squat'));
  });

  it('from the saved finish alone, swapped before a set: the one in its place has its name, done or not', async () => {
    const days = (done: number) => [day([saved('Leg Press', some(done, 3), { instead_of: 1, instead_of_name: 'Back Squat', asked_sets: 3 }), rowSaved])];
    expect(await lines({}, [press, row], days(3))).toEqual(told('Back Squat'));
    expect(await lines({}, [row], days(0))).toEqual([...plain.slice(2), 'Back Squat', '3 sets', 'Skipped']);
  });

  it('is read as one sentence', async () => {
    const v = await openFile([workout('w', [press, row], { not_done: [], swapped: [swap()] })], [], true);
    await waitFor(() => expect(v.getByLabelText(`Leg Press, in place of Back Squat, 3 sets · ${line(3)}`).props.accessible).toBe(true));
  });

  it('an exercise our list does not hold: its name is in the saved finish', async () => {
    const mine = lift('Sandbag March', null, 3);
    expect(await lines({ not_done: [], swapped: [swap(null)] }, [mine, row], [day([inSave('Sandbag March'), rowSaved])])).toEqual(['Sandbag March', ...told('Back Squat').slice(1)]);
  });

  it('one exercise of the coach, two in its place: each says so', async () => {
    const curl = lift('Leg Curl', null, 1);
    expect(await lines({ not_done: [], swapped: [swap(), swap('seed:legs-009')] }, [press, lift('Leg Extension', null, 1), curl, row]))
      .toEqual([...told('Back Squat').slice(0, 3), 'Leg Extension', 'In place of Back Squat', `1 set · ${line(1)}`, 'Leg Curl', `1 set · ${line(1)}`, ...plain.slice(2)]);
  });

  it.each<[string, Extra]>([['its empty list', { not_done: [], swapped: [] }], ['its "not known"', { not_done: null, swapped: null }]])(
    'the server\'s word wins over the saved finish: %s', async (_case, extra) => {
      const days = [day([saved('Back Squat', some(0, 3), { plan_order: 1, asked_sets: 3 }), inSave(), rowSaved])];
      expect(await lines(extra, [press, row], days)).toEqual(plain);
    });

  it.each<[string, Extra, unknown[], unknown[]]>([
    ['an added exercise beside a swapped one', { swapped: [swap('seed:legs-009')] }, [press, row], []],
    ['one name in place of two of the coach\'s', { swapped: [swap(), swap(PRESS, 'seed:legs-002', 3)] }, [press, row], []],
    ['the replaced one has no name in the saved finish', {}, [press, row], [day([inSave(), rowSaved])]],
    ['a finish without the mark', {}, [press, row], [day([saved('Back Squat', some(0, 3), { plan_order: 1, asked_sets: 3 }), saved('Leg Press', some(3, 3)), rowSaved])]],
    ['broken rows', { swapped: [null, 7, 'x', { ...swap(), plan_order: '1' }, { ...swap(), exercise_external_id: null }] }, [press, row], []],
    ['a list that is text', { swapped: 'Leg Press' }, [press, row], []],
  ])('no line where it is not known: %s', async (_case, extra, exercises, days) => {
    expect((await lines({ not_done: [], ...extra }, exercises, days)).slice(0, 4)).toEqual(plain);
  });

  it('the coach\'s own exercise of the same name does not say it, the swapped one does', async () => {
    const own = lift('Leg Press', 3, 3);
    expect(await lines({ not_done: [], swapped: [swap()] }, [own, row, { ...press, id: 'again' }])).toEqual([...plain, ...told('Back Squat').slice(0, 3)]);
  });

  it('two exercises of one name on that day, one swapped in and one added: neither says it', async () => {
    const twice = { not_done: [], swapped: [swap()] };
    const v = await openFile([workout('am', [press, row], twice), workout('pm', [press, row], twice)], [], true);
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20); }); });
    expect([card(v, 'am').slice(6), card(v, 'pm').slice(6)]).toEqual([plain, plain]);
  });

  const UUID = '3f0a73fa-3d3a-4f6d-bf30-532511b0fb75';
  it('the exercise the client did does not wait for the name of the other one', async () => {
    let answer: (value: unknown) => void = () => undefined;
    getById.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const v = await openFile([workout('w', [press, row], { not_done: [], swapped: [swap(PRESS, UUID)] })], [], true);
    expect(card(v).slice(6)).toEqual(plain);
    await act(async () => { answer({ data: { id: UUID, name: 'sled push' } }); });
    await waitFor(() => expect(card(v).slice(6)).toEqual(told('Sled Push')));
  });

  it('swapped and swapped back, the coach\'s exercise known by its id alone: no line once its name is there', async () => {
    getById.mockResolvedValue({ data: { id: UUID, name: 'sled push' } });
    const swapped = [{ plan_order: 1, exercise_external_id: UUID, done_exercise_external_id: null }];
    const v = await openFile([workout('w', [lift('Sled Push', null, 3), row], { not_done: [], swapped })], [day([saved('Sled Push', some(3, 3), { instead_of: 1 }), rowSaved])], true);
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 20); }); });
    expect(getById).toHaveBeenCalled();
    expect(card(v).slice(6)).toEqual(['Sled Push', ...plain.slice(1)]);
  });

  it('the same exercise by its id, under another name in the plan: no line', async () => {
    const swapped = [{ plan_order: 1, exercise_external_id: SQUAT, done_exercise_external_id: SQUAT }];
    const days = [day([saved('Back Squat', some(3, 3), { instead_of: 1, instead_of_name: 'Squat, heavy' }), rowSaved])];
    expect(await lines({ not_done: [], swapped }, [lift('Back Squat', null, 3), row], days)).toEqual(['Back Squat', ...plain.slice(1)]);
  });

  it('a name that does not come: no line, never the id', async () => {
    expect(await lines({ not_done: [], swapped: [swap(PRESS, UUID)] })).toEqual(plain);
  });
});

describe('not known: today\'s card, word for word', () => {
  const TODAY = ['6', 'Exercises', '17', 'Sets', '5,950', 'Volume (lb)', 'Back Squat', `2 sets · ${line(2)}`, ...EIGHT.slice(8)];
  it.each<[string, unknown[], unknown[]]>([
    ['a finish without the rows\' numbers', LOGGED, [day(PAYLOAD.map(({ plan_order: _o, asked_sets: _a, ...rest }: Extra) => rest))]],
    ['exercises of two planned days', LOGGED.map((e, i) => (i ? e : { ...e, plan_assignment_id: 'e', asked_sets: 3 })), [day(PAYLOAD), { ...day(PAYLOAD), id: 'e' }]],
    ['a planned day that is not in the answer', LOGGED, [{ ...day(PAYLOAD), id: 'other' }]],
    ['a workout that names no day', LOGGED.map((e) => ({ ...e, plan_assignment_id: null, plan_order: null })), [day(PAYLOAD)]],
    ['a finish of another version of the day', LOGGED, [day(PAYLOAD.slice(1))]],
    ['no finish', LOGGED, [day(PAYLOAD, { completion_payload: null })]],
    ['a finish that holds text', LOGGED, [day('Plank')]],
    ['a finish with broken rows', LOGGED, [day([null, 7, 'x', { plan_order: '5' }, { plan_order: -1, sets: [] }, { plan_order: 1.5 }])]],
  ])('%s', async (_case, exercises, days) => {
    expect(card(await openFile([workout('w', exercises)], days))).toEqual(TODAY);
  });

  it.each<[string, unknown]>([
    ['text', 'Plank'], ['a row without numbers', [{ exercise_external_id: 'seed:core-001' }]], ['nothing asked', [missing(5, 0, 'seed:core-001', 0)]],
    ['a row without an exercise', [{ ...missing(5, 0, ''), exercise_external_id: null }]], ['a row of nothing', [null]], ['a good row beside a broken one', [missing(5, 0, 'seed:core-001'), null]], ['a number under 0', [missing(5, -1, 'seed:core-001')]],
  ])('the server\'s list holds %s', async (_case, not_done) => {
    expect(card(await openFile([workout('w', LOGGED, { not_done })], [day(PAYLOAD)]))).toEqual(TODAY);
  });
});

describe('an exercise whose sets were all taken out in Edit workout stays in the workout with none', () => {
  const emptied = [lift('Back Squat', 1, 3), lift('Plank', 5, 0, { notes: 'Ticked by mistake', asked_sets: 3 })];
  const card5 = ['1 of 2', 'Exercises', '3 of 6', 'Sets', '1,050', 'Volume (lb)', 'Back Squat', `3 sets · ${line(3)}`, 'Plank', '3 sets', 'Skipped', 'Client note: Ticked by mistake'];

  it('it is the skipped one, not one more, and keeps the client\'s note; its own name needs no question', async () => {
    const v = await openFile([workout('w', emptied, { not_done: [missing(5, 0, '3f0a73fa-3d3a-4f6d-bf30-532511b0fb75')] })]);
    expect(card(v)).toEqual(card5);
    expect(getById).not.toHaveBeenCalled();
  });

  it.each([
    ['all of it done in a second workout of that day', { not_done: [] }, '2', '3', '0 sets'],
    ['some of it done in a second workout of that day', { not_done: [missing(5, 1)] }, '2', '3 of 5', '0 sets'],
    ['another one is skipped', { not_done: [missing(8, 0, 'seed:bw-087')] }, '2 of 3', '3 of 6', '0 sets'],
    ['the server does not know', { not_done: null }, '2', '3', '0 sets'],
    ['the server of today, that has only the asked sets', {}, '2', '3', '0 of 3 sets'],
  ])('%s: its line and its note stay', async (_, extra, exercises, sets, its) => {
    const v = await openFile([workout('w', emptied, extra)], [], true);
    expect(card(v).slice(0, 11)).toEqual([exercises, 'Exercises', sets, 'Sets', '1,050', 'Volume (lb)', 'Back Squat', `3 sets · ${line(3)}`, 'Plank', its, 'Client note: Ticked by mistake']);
  });

  it('sets that are there are never taken off the card, whatever the list says', async () => {
    const v = await openFile([workout('w', [lift('Back Squat', 1, 3), lift('Plank', 5, 2)], { not_done: [missing(5, 0)] })], [], true);
    expect(card(v).slice(6, 10)).toEqual(['Back Squat', `3 sets · ${line(3)}`, 'Plank', `2 sets · ${line(2)}`]);
  });
});

describe('the saved finish', () => {
  /** Rows of a finish that count how often their number is asked for. */
  const counting = (n: number) => {
    let asked = 0;
    const rows = Array.from({ length: n }, (_, i) => Object.defineProperty(saved(`Exercise ${i}`, some(0, 3), { asked_sets: 3 }), 'plan_order', { enumerable: true, get: () => { asked += 1; return i; } }));
    return { rows, asked: () => asked };
  };
  const readOf = (rows: unknown[]) => notDoneReader([{ exercises: [lift('Exercise 0', 0, 3)] }], [day(rows)])({ exercises: [lift('Exercise 0', 0, 3)] });

  it('is gone through once, not again for each of its rows', () => {
    const { rows, asked } = counting(200);
    expect(readOf(rows)?.rows).toHaveLength(199);
    expect(asked()).toBe(200);
  });

  it('is not read when it is longer than any workout: nothing is said of the rest of the day, as before', () => {
    const { rows, asked } = counting(201);
    expect(readOf(rows)).toEqual({ rows: [], whole: false });
    expect(asked()).toBe(0);
  });
});

describe('the name of a skipped exercise that only has an id', () => {
  const UUID = '3f0a73fa-3d3a-4f6d-bf30-532511b0fb75';
  const open = (id = UUID) => openFile([workout('w', [lift('Row', 1, 3)], { not_done: [missing(2, 0, id)] })], [], true);

  it('waits for its name, the numbers do not', async () => {
    let answer: (value: unknown) => void = () => undefined;
    getById.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    const v = await open();
    expect(card(v)).toEqual(['1 of 2', 'Exercises', '3 of 6', 'Sets', '1,050', 'Volume (lb)', 'Row', `3 sets · ${line(3)}`]);
    await act(async () => { answer({ data: { id: UUID, name: 'sled push' } }); });
    await waitFor(() => expect(card(v).slice(-3)).toEqual(['Sled Push', '3 sets', 'Skipped']));
  });

  it.each([[UUID, 'Exercise'], ['exr_41n2hxnFMotsXTj3', 'Exercise'], ['0025', 'Exercise'], ['sled-push', 'Sled Push']])(
    'a name that does not come: never the id (%s)', async (id, name) => {
      const v = await open(id);
      await waitFor(() => expect(card(v).slice(-3)).toEqual([name, '3 sets', 'Skipped']));
    });
});

describe('the Timeline', () => {
  function Timeline({ onRead }: { onRead: (lines: string[]) => void }) {
    const { timeline: events, loadTimeline } = useClientDetailData('client-a', testColors, 'coach-a');
    useEffect(() => { void loadTimeline(90); }, [loadTimeline]);
    onRead(events.map((e) => e.subtitle));
    return null;
  }
  it.each<[string, Extra, string]>([
    ['two skipped', { not_done: FROM_SERVER }, '6 of 8 exercises · 43 min'],
    ['only a set left out', { not_done: FROM_SERVER.slice(0, 1) }, '6 exercises · 43 min'],
    ['all done', { not_done: [] }, '6 exercises · 43 min'],
    ['not known', { not_done: null }, '6 exercises · 43 min'],
    ['a server without the list', {}, '6 exercises · 43 min'],
    ['none done, each set taken out later', { not_done: FROM_SERVER.slice(1), exercises: [lift('Plank', 5, 0)] }, '0 of 2 exercises · 43 min'],
    ['one skipped that stands there without a set', { not_done: FROM_SERVER.slice(1), exercises: [...LOGGED, lift('Plank', 5, 0)] }, '6 of 8 exercises · 43 min'],
    ['one of three', { not_done: FROM_SERVER.slice(1), exercises: LOGGED.slice(0, 1) }, '1 of 3 exercises · 43 min'],
  ])('%s', async (_case, extra, words) => {
    timeline.mockResolvedValue({ data: { workouts: [workout('w', LOGGED, extra)] } });
    let lines: string[] = [];
    await render(<Timeline onRead={(l) => { lines = l; }} />);
    await waitFor(() => expect(lines).toEqual([words]));
  });
});

// The four phones of the coach's pages, and the narrowest one.
it.each([[412, 915], [360, 780], [393, 852], [440, 956], [320, 693]].flatMap(([width, height]) => [1, 1.3, 2].map((fontScale) => [width, height, fontScale])))(
  'on a phone %s x %s with text at %s "Skipped" is whole, beside a long name, and the three numbers stand on one line each, in one size', async (width, height, fontScale) => {
    mockWindow = { width, height, scale: 2, fontScale };
    const long = 'Single Leg Romanian Deadlift With Dumbbells And A Slow Way Down';
    const rows = PAYLOAD.map((e) => (e.exerciseName === 'Plank' ? { ...e, exerciseName: long } : e));
    const v = await openFile([workout('w', LOGGED)], [day(rows)]);
    // Without the limit of one line: a number that does not fit turns, and is not cut in silence.
    const free = (part: Part): Part => ({ type: part.type, props: { ...part.props, numberOfLines: undefined }, children: part.children?.map((c) => (typeof c === 'string' ? c : free(c))) ?? null });
    const placed = onPhone((v.container.children as unknown as Part[]).map(free), { width, height, fontScale });
    const texts = placed.filter(({ part }) => part.type === 'Text');
    const at = (word: string) => {
      const found = texts.find(({ part }) => say(part as never) === word);
      if (!found) throw new Error(`"${word}" is not on the card`);
      return found;
    };
    const [name, skipped, ...numbers] = [at(long), at('Skipped'), at('6 of 8'), at('17 of 24'), at('5,950')];
    const lines = ({ part, height: h }: Placed) => Math.round(h / ((StyleSheet.flatten(part.props.style as object) as { lineHeight: number }).lineHeight * fontScale));
    expect(lines(skipped)).toBe(1);
    expect(name.x + name.width).toBeLessThan(skipped.x);
    expect(skipped.x + skipped.width).toBeLessThanOrEqual(width - layout.gutter);
    expect(numbers.map(lines)).toEqual([1, 1, 1]);
    expect(new Set(numbers.map(({ part }) => (StyleSheet.flatten(part.props.style as object) as { fontSize: number }).fontSize)).size).toBe(1);
  });
