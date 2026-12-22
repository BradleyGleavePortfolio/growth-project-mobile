/**
 * EXERCISE-LIST-M (#ALM-E170): the phone uses our own exercise list, a copy of the server's rows inside the app.
 * Here: the rows, their chip words, the one search of both client pickers (the server's 40 searches, from
 * growth-project-backend test/exercise-own-list.spec.ts), old names, body weight, and what is kept on the phone.
 * The two pickers themselves are in exerciseListM.screen.test.tsx.
 */
import * as fs from 'fs';
import * as path from 'path';
import React from 'react';
import { renderHook, waitFor } from '@testing-library/react-native';
import { dehydrate, QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockGetById = jest.fn();
jest.mock('../api/exerciseLibraryApi', () => ({ exerciseLibraryApi: { getById: (...a: unknown[]) => mockGetById(...a) } }));
// The phone's database file at its edge: the tables it holds, and the rows of the old exercise table.
let mockTables: Map<string, Array<Record<string, unknown>>>;
jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: async () => ({
    execAsync: async (sql: string) => {
      for (const [, made, dropped] of sql.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)|DROP TABLE IF EXISTS (\w+)/g)) {
        if (made && !mockTables.has(made)) mockTables.set(made, []);
        if (dropped) mockTables.delete(dropped);
      }
    },
    runAsync: async (sql: string, [id, name, muscle, equipment]: unknown[] = []) => {
      if (sql.includes('INSERT INTO exercises')) mockTables.get('exercises')!.push({ id, name, muscle, equipment });
    },
    getFirstAsync: async (sql: string) => (sql.includes('FROM exercises') ? { c: mockTables.get('exercises')!.length } : null),
    getAllAsync: async (sql: string) => (sql.includes('FROM exercises') ? mockTables.get('exercises')! : []),
  }),
}));

import { initDatabase } from '../db/database';
import { getAllExercises } from '../db/workoutDb';
import { bodyWeightMap, byIdQuery } from '../hooks/exerciseByIdQuery';
import { useBodyWeightExercises } from '../hooks/useBodyWeightExercises';
import { useExerciseNames } from '../hooks/useExerciseNames';
import { MUSCLES } from '../screens/client/active-workout/ExerciseImage';
import { previousSets, workoutSummary, type LoggedWorkout } from '../screens/client/active-workout/sessionQuality';
import { isBodyWeightEquipment } from '../utils/workout/bodyWeight';
import { prettifyExerciseName } from '../utils/workout/buildActiveWorkout';

type Row = { id: string; name: string; muscle: string; equipment: string; aliases?: string[]; bodyPart?: string; target?: string; level?: string };
type Helper = {
  pickExercises: <T extends Row>(rows: readonly T[], typed: string, muscle: string) => T[];
  exerciseByName: <T extends Row>(rows: readonly T[], name: string) => T | undefined;
};
// Asked for inside each case, so each one is red by itself where the file does not exist yet.
const helper = () => jest.requireActual<Helper>('../utils/workout/exerciseSearch');
const rows = async () => (await getAllExercises()) as Row[];
const pick = async (typed: string, muscle = 'All') => helper().pickExercises(await rows(), typed, muscle).map((r) => r.name);

const offline = () => Promise.reject(Object.assign(new Error('Network Error'), { code: 'ERR_NETWORK' }));
let qc: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={qc}>{children}</QueryClientProvider>;
beforeEach(() => {
  mockTables = new Map([['exercises', []]]);
  mockGetById.mockReset();
  mockGetById.mockImplementation(offline);
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});
afterEach(() => qc.clear());

describe('the list in the app', () => {
  it('has the 392 rows of the server in its order, each id and name once', async () => {
    const list = await rows();
    expect(list).toHaveLength(392);
    expect(new Set(list.map((r) => r.id)).size).toBe(392);
    expect(new Set(list.map((r) => r.name.toLowerCase())).size).toBe(392);
    expect(list.every((r) => r.id.startsWith('seed:'))).toBe(true);
    expect(list[0]).toMatchObject({ id: 'seed:push-003', name: 'Push Up', muscle: 'chest', target: 'pectorals', equipment: 'body weight' });
    expect(list.slice(0, 5).map((r) => r.name)).toEqual(['Push Up', 'Pull Up', 'Bodyweight Squat', 'Plank', 'Dip']);
  });

  it('every chip has rows, and only the 6 forearm rows have no chip', async () => {
    const list = await rows();
    for (const chip of MUSCLES) expect([chip, (await pick('', chip)).length > 0]).toEqual([chip, true]);
    expect(await pick('', 'stretching')).toHaveLength(41);
    expect(list.filter((r) => !MUSCLES.includes(r.muscle)).map((r) => `${r.name}: ${r.muscle}`)).toEqual([
      'Farmers Walk: forearms', 'Reverse Curl: forearms', 'Wrist Curl: forearms',
      'Reverse Wrist Curl: forearms', 'Plate Pinch: forearms', 'Wrist Roller: forearms',
    ]);
  });

  it.each([
    ['Foam Rolling', 'stretching'], ['Thruster', 'full body'], ['Devil Press', 'full body'], ['Back Squat', 'legs'],
    ['Standing Calf Raise', 'legs'], ['Barbell Curl', 'biceps'], ['Skullcrusher', 'triceps'], ['Frog Stand', 'shoulders'],
    ['Overhead Press', 'shoulders'], ['Dead Hang', 'back'], ['Burpee', 'cardio'], ['Plank', 'core'], ['Dip', 'chest'],
    ['Back Lever', 'back'], ['Wall Handstand Hold', 'shoulders'], ['Pause Squat', 'legs'], ['Single Leg Balance', 'stretching'],
  ])('%s is under %s', async (name, chip) => {
    expect((await rows()).find((r) => r.name === name)?.muscle).toBe(chip);
  });

  it('no picture address of an outside site is left in the app', () => {
    const files = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
      const at = path.join(dir, e.name);
      if (e.isDirectory()) return e.name === '__tests__' ? [] : files(at);
      return /\.tsx?$/.test(e.name) ? [at] : [];
    });
    const src = path.resolve(__dirname, '..');
    expect(files(src).filter((f) => /free-exercise-db|raw\.githubusercontent/.test(fs.readFileSync(f, 'utf8')))).toEqual([]);
  });
});

describe('opening the app', () => {
  it('an install that holds the old 152 rows drops them and answers the new list, with no connection', async () => {
    mockTables = new Map([['exercises', Array.from({ length: 152 }, (_, i) => ({
      id: `ex_${i}`, name: i ? `Old row ${i}` : 'Push-Ups', muscle: 'chest', equipment: 'bodyweight',
    }))]]);
    await initDatabase();
    expect(mockTables.has('exercises')).toBe(false);
    expect((await rows()).map((r) => r.id).slice(0, 2)).toEqual(['seed:push-003', 'seed:pull-001']);
  });

  it('a new install never makes the old table, and keeps the tables a workout needs', async () => {
    mockTables = new Map();
    await initDatabase();
    expect(mockTables.has('exercises')).toBe(false);
    expect([...mockTables.keys()]).toEqual(expect.arrayContaining(['workout_routines', 'workout_sessions', 'exercise_logs']));
    expect(await rows()).toHaveLength(392);
  });
});

// The 40 searches of the server's own test: the first three answers.
const FORTY_SEARCHES: Array<[string, string[]]> = [
  ['push up', ['Push Up', 'Handstand Push Up', 'Incline Push Up']],
  ['pushup', ['Push Up', 'Handstand Push Up', 'Incline Push Up']],
  ['press up', ['Push Up', 'Handstand Push Up', 'Incline Push Up']],
  ['pull-ups', ['Pull Up', 'Scapular Pull Up', 'Assisted Pull Up']],
  ['chin up', ['Chin Up', 'Assisted Pull Up', 'Neutral Grip Pull Up']],
  ['dips', ['Dip', 'Dip Support Hold', 'Bench Dip']],
  ['muscle up', ['Muscle Up', 'Negative Muscle Up']],
  ['handstand', ['Handstand Hold', 'Handstand Push Up', 'Wall Handstand Hold']],
  ['front lever', ['Front Lever', 'Tuck Front Lever', 'Advanced Tuck Front Lever']],
  ['air squat', ['Bodyweight Squat', 'Sit To Stand']],
  ['squat', ['Back Squat', 'Bodyweight Squat', 'Pistol Squat']],
  ['rdl', ['Romanian Deadlift', 'Bodyweight Single Leg Deadlift', 'Dumbbell Romanian Deadlift']],
  ['deadlift', ['Deadlift', 'Bodyweight Single Leg Deadlift', 'Romanian Deadlift']],
  ['bench', ['Barbell Bench Press', 'Bench Dip', 'Decline Sit Up']],
  ['ohp', ['Overhead Press']],
  ['military press', ['Overhead Press', 'Seated Barbell Overhead Press']],
  ['bent over row', ['Barbell Row', 'Bent Over Dumbbell Row', 'Reverse Grip Barbell Row']],
  ['lat pulldown', ['Lat Pulldown', 'Close Grip Lat Pulldown', 'Reverse Grip Lat Pulldown']],
  ['bulgarian', ['Bulgarian Split Squat']],
  ['hip thrust', ['Hip Thrust', 'Dumbbell Hip Thrust', 'Glute Bridge']],
  ['kb swing', ['Kettlebell Swing']],
  ['farmers carry', ['Farmers Walk']],
  ['lunge', ['Forward Lunge', 'Lunge With Twist', 'Reverse Lunge']],
  ['step ups', ['Box Step Up', 'Dumbbell Step Up']],
  ['bicep curl', ['Dumbbell Curl', 'Machine Biceps Curl', 'Barbell Curl']],
  ['hammer curl', ['Dumbbell Hammer Curl']],
  ['tricep pushdown', ['Triceps Pushdown', 'Band Triceps Extension']],
  ['skull crusher', ['Skullcrusher', 'Dumbbell Skullcrusher', 'Bodyweight Triceps Extension']],
  ['side raise', ['Lateral Raise', 'Side Lying Leg Raise', 'Cable Lateral Raise']],
  ['rear delt fly', ['Reverse Fly', 'Cable Rear Delt Fly', 'Reverse Pec Deck']],
  ['calf raise', ['Standing Calf Raise', 'Bodyweight Calf Raise', 'Single Leg Calf Raise']],
  ['hamstring curl', ['Leg Curl', 'Nordic Hamstring Curl', 'Sliding Leg Curl']],
  ['glutes', ['Glute Bridge', 'Single Leg Glute Bridge', 'Curtsy Lunge']],
  ['abs', ['Crunch', 'Ab Wheel Rollout', 'Hollow Hold']],
  ['plank', ['Plank', 'Plank Shoulder Tap', 'Plank To Push Up']],
  ['run', ['Outdoor Run', 'Easy Run', 'Long Run']],
  ['1 mile run', ['Outdoor Run']],
  ['bike', ['Stationary Bike', 'Air Bike', 'Recumbent Bike']],
  ['stretch', ['Hip Flexor Stretch', 'Figure Four Stretch', 'Calf Stretch']],
  ['band', ['Band Assisted Pull Up', 'Band Row', 'Band Chest Press']],
];

describe('typing in a picker', () => {
  it.each(FORTY_SEARCHES)('"%s" answers %j first, as the server does', async (typed, first) => {
    expect((await pick(typed)).slice(0, 3)).toEqual(first);
  });

  it.each([
    ['walk', ['Walk', 'Walking Lunge']], // the exact name, though Walking Lunge is higher in the list
    ['waist', ['Plank', 'Side Plank', 'Dead Bug']], ['upper arms', ['Bench Dip', 'Assisted Dip', 'Bodyweight Triceps Extension']],
    ['leverage machine', ['Assisted Pull Up', 'Assisted Dip', 'Leg Press']], ['lower back', ['Superman', 'Deadlift', 'Rack Pull']],
  ])('"%s", an exact name or a word the list has another word for, answers %j first', async (typed, first) => {
    expect((await pick(typed)).slice(0, first.length)).toEqual(first);
  });

  it('nothing typed, spaces or signs: the whole list in its own order; another alphabet: an honest empty answer', async () => {
    const all = (await rows()).map((r) => r.name);
    for (const typed of ['', '   ', '--']) expect(await pick(typed)).toEqual(all);
    expect(await pick('\u043f\u043b\u0430\u043d\u043a\u0430')).toEqual([]);
    expect((await pick('  PUSH  UPS '))[0]).toBe('Push Up');
  });

  it('a chip and typed words apply together, and the chip\'s own word finds its rows', async () => {
    expect(await pick('foam', 'stretching')).toEqual(['Foam Roll Quads', 'Foam Roll Calves', 'Foam Roll Lats', 'Foam Roll Upper Back', 'Foam Rolling']);
    expect(await pick('foam', 'chest')).toEqual([]);
    expect(await pick('stretching')).toHaveLength(41);
    // "stretching" holds the letters "chin": a stretch is no answer to it.
    expect(await pick('chin', 'stretching')).toEqual([]);
  });

  it('a row with no other names, target or body part is still found by name, muscle and tool', () => {
    const bare = [
      { id: 'a', name: 'Row', muscle: 'back', equipment: 'Cable' },
      { id: 'b', name: 'Bench press', muscle: 'chest', equipment: 'Barbell' },
    ];
    for (const [typed, id] of [['row', 'a'], ['cab', 'a'], ['back', 'a'], ['b', 'b'], ['chest', 'b'], ['presses', 'b']]) {
      expect([typed, helper().pickExercises(bare, typed, 'All')[0]?.id]).toEqual([typed, id]);
    }
    expect(helper().pickExercises(bare, 'zzz', 'All')).toEqual([]);
  });
});

// The server's own cases for its order rule (test/exercise-own-list.spec.ts), and the same under the phone's chips.
describe('a muscle, a body part or a tool is what matched: advanced rows come last', () => {
  const advancedLast = (list: Row[]) => [...list.filter((r) => r.level !== 'advanced'), ...list.filter((r) => r.level === 'advanced')].map((r) => r.name);

  it.each([
    ['shoulders', 'Pike Push Up, Wall Handstand Hold, Scapular Push Up, Planche Lean, Overhead Press, Dumbbell Shoulder Press, Push Press, Upright Row'],
    ['arms', 'Bench Dip, Assisted Dip, Bodyweight Triceps Extension, Dip Support Hold, Negative Dip, Frog Stand, Close Grip Bench Press, Farmers Walk'],
    ['back', 'Pull Up, Chin Up, Inverted Row, Suspension Row, Dead Hang, Superman, Scapular Pull Up, Assisted Pull Up'],
    ['chest', 'Push Up, Dip, Incline Push Up, Decline Push Up, Diamond Push Up, Knee Push Up, Close Grip Push Up, Wall Push Up'],
    ['core', 'Plank, Side Plank, Dead Bug, Crunch, Ab Wheel Rollout, Russian Twist, Hanging Knee Raise, Hollow Hold'],
  ])('typing "%s"', async (typed, first) => {
    expect((await pick(typed)).slice(0, 8).join(', ')).toBe(first);
  });

  it('half a word does the same: "delt" for the front, side and rear delts', async () => {
    const byMuscle = helper().pickExercises(await rows(), 'delt', 'All').filter((r) => !/delt/i.test([r.name, ...(r.aliases ?? [])].join(' ')));
    const inOrder = (await rows()).filter((r) => byMuscle.includes(r));
    expect(byMuscle.some((r) => r.level === 'advanced')).toBe(true);
    expect(byMuscle.map((r) => r.name)).toEqual(advancedLast(inOrder));
  });

  it.each(['chest', 'back', 'shoulders', 'legs', 'triceps', 'core', 'full body', 'cardio'])('the chip %s, nothing typed', async (chip) => {
    const under = (await rows()).filter((r) => r.muscle === chip);
    expect(under.some((r) => r.level === 'advanced')).toBe(true);
    expect(await pick('', chip)).toEqual(advancedLast(under));
  });

  it('a better match stays first, a name that matched moves nothing, and the whole list keeps its order', async () => {
    expect((await pick('handstand push up', 'shoulders'))[0]).toBe('Handstand Push Up');
    // The first two are advanced, the third is not: the score counts before the level.
    expect((await pick('handstand', 'shoulders')).slice(0, 3)).toEqual(['Handstand Hold', 'Handstand Push Up', 'Wall Handstand Hold']);
    const squats = await pick('squat');
    expect(squats.indexOf('Pistol Squat')).toBeLessThan(squats.indexOf('Jump Squat'));
    expect(await pick('')).toEqual((await rows()).map((r) => r.name));
  });

  it('a row found by its chip word is found by muscle; a row that says no level is not advanced', () => {
    const row = (name: string, level?: string) => ({ id: name, name, muscle: 'stretching', equipment: 'band', level });
    const list = [row('Hard', 'advanced'), row('Plain'), row('Easy', 'beginner')];
    for (const [typed, chip] of [['stretching', 'All'], ['band', 'All'], ['', 'Stretching']]) {
      expect(helper().pickExercises(list, typed, chip).map((r) => r.name)).toEqual(['Plain', 'Easy', 'Hard']);
    }
  });
});

const session = (name: string, weight = 0) => ({ exerciseId: 'x', exerciseName: name, sets: [{ weight, reps: 8, completed: true }] });
const saved = (name: string, weight: number): LoggedWorkout => ({
  id: name, exercises: [{ exercise_name: name, muscle_group: 'chest', sets_completed: 1, reps_per_set: [8], weight_per_set: [weight] }],
});

describe('old names', () => {
  it.each([
    ['Push-Ups', 'Push Up'], ['Push Up', 'Push-Ups'], ['Tricep Pushdown', 'Triceps Pushdown'], ['Barbell Squat', 'Back Squat'],
  ])('%s and %s are one exercise: the previous sets and the best carry over', (today, before) => {
    expect(previousSets([saved(before, 60)], today)).toEqual([{ weight: 60, reps: 8, completed: false }]);
    expect(workoutSummary([session(today, 65)], [saved(before, 60)]).records).toEqual([{ name: today, weight: 65 }]);
    expect(workoutSummary([session(today, 55)], [saved(before, 60)]).records).toEqual([]);
  });

  it('a name the list does not hold still matches only itself', () => {
    expect(previousSets([saved('Svend Press', 25)], 'svend press ')).toHaveLength(1);
    expect(previousSets([saved('Svend Press', 25)], 'Bradford Press')).toEqual([]);
    expect(previousSets([saved('Dumbbell Bench Press', 25)], 'Barbell Bench Press')).toEqual([]);
  });

  it('the exact name wins over another row\'s other name, and an other name two rows share matches nothing', () => {
    const row = (id: string, name: string, aliases?: string[]) => ({ id, name, aliases, muscle: 'back', equipment: 'cable' });
    const list = [row('a', 'High Row', ['low row', 'shared']), row('b', 'Low Row', ['shared']), row('c', 'Plain')];
    expect(helper().exerciseByName(list, 'low-rows')?.id).toBe('b');
    expect(helper().exerciseByName(list, 'Shared')).toBeUndefined();
    expect(helper().exerciseByName(list, 'plain')?.id).toBe('c');
    expect(helper().exerciseByName(list, '')).toBeUndefined();
  });

  it.each([
    ['seed:push-001', 'Barbell Bench Press'], ['seed:mob-002', "World's Greatest Stretch"], ['seed:push-999', 'Exercise'],
    ['0025', 'Exercise'], ['seed:dumbbell_row', 'Dumbbell Row'], ['incline-dumbbell-press', 'Incline Dumbbell Press'], ['', ''],
  ])('the id %p reads %p with no answer from the server', (id, name) => {
    expect(prettifyExerciseName(id)).toBe(name);
  });
});

describe('body weight', () => {
  it.each([
    ['body weight', true], ['pull up bar', true], ['dip bars', true], ['rings', true], ['suspension straps', true], ['plyo box', true],
    ['ab wheel', true], ['rope', true], ['foam roller', true], ['bench', true], ['stability ball', true],
    ['sandbag', false], ['barbell', false], ['band', false], ['machine', false], ['medicine ball', false],
  ])('equipment %p -> %p', (equipment, expected) => {
    expect(isBodyWeightEquipment(equipment)).toBe(expected);
  });

  const ROWS: Array<[string, string, boolean]> = [
    ['Chin Up', 'seed:bw-035', true], ['Hanging Leg Raise', 'seed:bw-109', true], ['Ab Wheel Rollout', 'seed:bw-112', true],
    ['Jump Rope', 'seed:cardio-004', true], ['Barbell Bench Press', 'seed:push-001', false],
  ];
  it.each(ROWS)('%s, id %s, with no answer from the server: body weight %p', async (name, id, expected) => {
    const { result } = await renderHook(() => useBodyWeightExercises([id], { [id]: name }), { wrapper });
    await waitFor(() => expect(result.current).toEqual({ [id]: expected }));
  });

  it.each([
    ['Box Jumps', true], ['Bench Dip', true], ['Decline Sit-Up', true], ['Push-Ups', true], ['Hanging Leg Raises', true],
    ['Sandbag Clean', false], ['Barbell Squat', false], ['Svend Press', undefined],
  ])('a kept row named %s, from the old list: body weight %p', async (name, expected) => {
    const { result } = await renderHook(() => useBodyWeightExercises(['ex_old'], { ex_old: name }), { wrapper });
    await waitFor(() => expect(mockGetById).toHaveBeenCalled());
    await waitFor(() => expect(result.current.ex_old).toBe(expected));
  });

  it('names and body weight of a plan come from the list until the server answers; its answer is first', async () => {
    const ids = ['seed:push-001', 'seed:bw-035', '0025'];
    const plan = await renderHook(() => useExerciseNames(ids), { wrapper });
    expect(plan.result.current.names).toEqual({ 'seed:push-001': 'Barbell Bench Press', 'seed:bw-035': 'Chin Up' });
    expect(plan.result.current.bodyWeight).toEqual({ 'seed:push-001': false, 'seed:bw-035': true });
    expect(bodyWeightMap(['seed:bw-035'], [{ data: { equipment: 'barbell' } as never }])).toEqual({ 'seed:bw-035': false });
    qc.clear();
    mockGetById.mockImplementation((id: string) => Promise.resolve({ data: { id, name: 'server name', equipment: 'barbell' } }));
    const answered = await renderHook(() => useExerciseNames(['seed:bw-035']), { wrapper });
    await waitFor(() => expect(answered.result.current.names).toEqual({ 'seed:bw-035': 'Server Name' }));
    expect(answered.result.current.bodyWeight).toEqual({ 'seed:bw-035': false });
  });
});

it('an answer about an outside id is not written to the phone\'s storage; one about our own list is', async () => {
  mockGetById.mockImplementation((id: string) => Promise.resolve({ data: { id, name: 'a name', equipment: 'barbell' } }));
  for (const id of ['0025', 'seed:push-001', 'ex_old']) await qc.fetchQuery(byIdQuery(id));
  // The app's own rule for what is saved (services/queryClient.ts shouldDehydrateQuery).
  const kept = dehydrate(qc, { shouldDehydrateQuery: (q) => q.meta?.persist !== false }).queries.map((q) => q.queryKey[2]);
  expect(kept).toEqual(['seed:push-001']);
});
