/**
 * AI-DRAFT-EDITS-M (owner list item 29, "MUST BE FIXED V1", #ALM-E121; ALM-D124 option 1).
 *
 * A coach's edits on an AI workout draft must reach the client at approve.
 * The fake server below copies the backend at main e9fe907a exactly, plus
 * b#1302 (AI-WEEK-NOTE-BE, which merges and deploys before this PR):
 *   - POST /coach/ai/drafts/:id/edit merges the patch over generatedPayload at
 *     the top level (coach-ai.service.ts editDraft);
 *   - POST /coach/ai/drafts/:id/approve reads generatedPayload.days and
 *     writes one plan per day: name "<summary 40> – <day.name or WnDn>", rows
 *     exercise_external_id, order, sets, reps_or_duration_seconds, unitOf(row),
 *     weight_lbs, rest_seconds, superset_group_id, notes
 *     (coach-ai.service.ts materializeWorkoutProgram, plan-exercise-fields.ts unitOf).
 *     sets and reps_or_duration_seconds are Int columns, so a fraction or a
 *     zero is refused here as the database would refuse it;
 *   - b#1302: approve also copies each week's note into every assignment it
 *     makes for that week's days, as the coach's day note (client_note) the
 *     client's Train day leads its note card with (ai-week-notes.ts aiWeekNotes).
 * What the client sees for a row's name is the catalog name, or for a name
 * slug the phone's own fallback, prettifyExerciseName (TrainToday,
 * WorkoutAssignmentDetailScreen); its coach note is the row's notes.
 */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { prettifyExerciseName } from '../utils/workout/buildActiveWorkout';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../theme/tokens').lightTokens }),
}));
jest.mock('../components/coach/ai-builder/useAiBuilder', () => ({ fireAiHaptic: jest.fn() }));
const mockGetDraft = jest.fn();
const mockEditDraft = jest.fn();
const mockApproveDraft = jest.fn();
const mockRejectDraft = jest.fn();
jest.mock('../api/coachAi', () => ({
  __esModule: true,
  default: {
    getDraft: (...args: unknown[]) => mockGetDraft(...args),
    editDraft: (...args: unknown[]) => mockEditDraft(...args),
    approveDraft: (...args: unknown[]) => mockApproveDraft(...args),
    rejectDraft: (...args: unknown[]) => mockRejectDraft(...args),
  },
}));

import AIWorkoutDraftScreen from '../screens/coach/AIWorkoutDraftScreen';

type Row = Record<string, unknown>;
type Day = { week: number; day: number; name: string; type: string; duration_estimate_minutes?: number; exercises: Row[] };
type Payload = Record<string, unknown> & { summary: string; days: Day[] };
type Delivered = { planName: string; type: string; minutes: number | undefined; client_note: string | null; rows: Row[] };

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

// The server's own shape, as the AI writes it (workout-program.prompt.ts validate).
const SERVER_PAYLOAD: Payload = {
  summary: 'Two weeks of upper and lower strength for a returning lifter',
  weeks: 2,
  days_per_week: 2,
  coach_notes: 'Build up slowly.',
  days: [
    {
      week: 1, day: 1, name: 'Upper A', type: 'strength', duration_estimate_minutes: 50, exercises: [
        { exercise_external_id: 'barbell-bench-press', name: 'Barbell Bench Press', order: 1, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 135, rest_seconds: 90, superset_group_id: 'a', notes: 'Pause on the chest' },
        { exercise_external_id: 'plank', name: 'Plank', order: 2, sets: 3, reps_or_duration_seconds: 45, unit: 'seconds', weight_lbs: null, rest_seconds: 60, superset_group_id: 'a', notes: null },
      ],
    },
    {
      week: 1, day: 2, name: 'Lower A', type: 'strength', duration_estimate_minutes: 55, exercises: [
        { exercise_external_id: 'seed:back-squat', name: 'Back squat', order: 1, sets: 4, reps_or_duration_seconds: 6, unit: 'reps', weight_lbs: 185, rest_seconds: 120, superset_group_id: null, notes: null },
      ],
    },
    {
      week: 2, day: 1, name: 'Upper B', type: 'strength', duration_estimate_minutes: 50, exercises: [
        { exercise_external_id: 'dumbbell-row', name: 'Dumbbell Row', order: 1, sets: 3, reps_or_duration_seconds: 12, unit: 'reps', weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null },
      ],
    },
  ],
};

// A draft that today's app saved: its edits went into a `weeks` list beside the
// untouched `days` (bench 5 sets, Day 1 focus "Push", week 1 note "Easy week").
const LEGACY_PAYLOAD: Payload = {
  ...clone(SERVER_PAYLOAD),
  title: SERVER_PAYLOAD.summary.slice(0, 60),
  weeks: [
    {
      week: 1, notes: 'Easy week', days: [
        { day: 1, focus: 'Push', exercises: [
          { name: 'Barbell Bench Press', sets: 5, reps: '10', rir: null, rpe: null, notes: 'Pause on the chest' },
          { name: 'Plank', sets: 3, reps: '45', rir: null, rpe: null, notes: null },
        ] },
        { day: 2, focus: 'Lower A', exercises: [
          { name: 'Back squat', sets: 4, reps: '6', rir: null, rpe: null, notes: null },
        ] },
      ],
    },
    {
      week: 2, days: [
        { day: 1, focus: 'Upper B', exercises: [
          { name: 'Dumbbell Row', sets: 3, reps: '12', rir: null, rpe: null, notes: null },
        ] },
      ],
    },
  ],
};

let stored: Payload;
let delivered: Delivered[] | null;
let calls: string[];

function unitOf(row: Row): 'reps' | 'seconds' {
  if (row.unit === 'seconds' || row.unit === 'reps') return row.unit;
  return typeof row.notes === 'string' && row.notes.startsWith('SECONDS.') ? 'seconds' : 'reps';
}

// b#1302 ai-week-notes.ts aiWeekNotes, line for line: the week notes by week number, as the coach
// day-note route stores a note (at most 500 characters as sent, trimmed, blank is none); a `weeks`
// list (what today's app saves) is the newer save, else `week_notes` (this PR's phone).
const COACH_TEXT_MAX = 500;
const asRaw = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {});
function weekNotesOf(payload: unknown): Map<number, string> {
  const raw = asRaw(payload);
  const list: unknown[] = Array.isArray(raw.weeks) ? raw.weeks : Array.isArray(raw.week_notes) ? raw.week_notes : [];
  const out = new Map<number, string>();
  for (const item of list) {
    const { week, notes } = asRaw(item);
    if (typeof week !== 'number' || typeof notes !== 'string' || notes.length > COACH_TEXT_MAX) continue;
    const note = notes.trim();
    if (note) out.set(week, note);
  }
  return out;
}

function materialize(payload: Payload): Delivered[] {
  const days = payload.days;
  if (!Array.isArray(days) || days.length === 0) throw new Error('Workout program payload has no days');
  const weekNotes = weekNotesOf(payload);
  return days.map((day) => ({
    planName: `${payload.summary?.slice(0, 40) || 'AI program'} – ${day.name || `W${day.week}D${day.day}`}`.slice(0, 100),
    type: day.type,
    minutes: day.duration_estimate_minutes,
    // b#1302: the assignment's coach day note is its week's note (week_index + 1 is the day's week).
    client_note: weekNotes.get(Math.max(0, Math.trunc(Number(day.week) || 1) - 1) + 1) ?? null,
    rows: day.exercises.map((row) => {
      for (const key of ['sets', 'reps_or_duration_seconds'] as const) {
        const n = row[key];
        if (typeof n !== 'number' || !Number.isInteger(n) || n < 1) throw new Error(`Int column ${key} refused ${String(n)}`);
      }
      return {
        exercise_external_id: row.exercise_external_id,
        order: row.order,
        sets: row.sets,
        reps_or_duration_seconds: row.reps_or_duration_seconds,
        unit: unitOf(row),
        weight_lbs: row.weight_lbs ?? null,
        rest_seconds: row.rest_seconds ?? null,
        superset_group_id: row.superset_group_id ?? null,
        notes: row.notes ?? null,
      };
    }),
  }));
}

const draftRow = () => ({
  id: 'draft-1', type: 'WORKOUT_PROGRAM', clientId: 'client-1', status: 'DRAFT',
  modelUsed: 'internal-model', tokensIn: 1, tokensOut: 1, costCents: 1,
  generatedPayload: clone(stored),
});

const Stack = createNativeStackNavigator();

async function openDraft() {
  const navigation = createNavigationContainerRef<ParamListBase>();
  const screen = await render(
    <NavigationContainer
      ref={navigation}
      initialState={{ index: 1, routes: [{ name: 'ClientDetail' }, { name: 'AIWorkoutDraft' }] }}
    >
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="ClientDetail">{() => <Text>Client detail</Text>}</Stack.Screen>
        <Stack.Screen
          name="AIWorkoutDraft" component={AIWorkoutDraftScreen}
          initialParams={{ draftId: 'draft-1', clientId: 'client-1', clientName: 'Test client' }}
        />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await screen.findByTestId('workout-sets-0-0-0');
  return screen;
}
type Screen = Awaited<ReturnType<typeof openDraft>>;

/** Close the screen and open it again (a fresh mount reads the stored draft). */
async function reopen(): Promise<Screen> {
  await cleanup();
  return openDraft();
}

// Render order of the repeated labels: bench (W1 D1 #1), plank (W1 D1 #2),
// squat (W1 D2 #1), row (W2 D1 #1).
const BENCH = { sets: 'workout-sets-0-0-0', reps: 'workout-reps-0-0-0', name: ['Exercise 1 name', 0], notes: ['Exercise 1 notes', 0], rir: 0, rpe: 0 } as const;
const PLANK = { sets: 'workout-sets-0-0-1', reps: 'workout-reps-0-0-1', name: ['Exercise 2 name', 0], notes: ['Exercise 2 notes', 0], rir: 1, rpe: 1 } as const;
const SQUAT = { sets: 'workout-sets-0-1-0', reps: 'workout-reps-0-1-0', name: ['Exercise 1 name', 1], notes: ['Exercise 1 notes', 1], rir: 2, rpe: 2 } as const;

const byLabel = (screen: Screen, [label, n]: readonly [string, number]) => screen.getAllByLabelText(label)[n];
const valueOf = (el: { props: { value?: unknown } }) => el.props.value;

async function type(el: Parameters<typeof fireEvent.changeText>[0], text: string) {
  await fireEvent.changeText(el, text);
}

async function chooseAlert(label: string) {
  const all = jest.mocked(Alert.alert).mock.calls;
  const button = all[all.length - 1]?.[2]?.find((item) => item.text === label);
  expect(button).toBeDefined();
  await act(async () => { await button?.onPress?.(); });
}

async function save(screen: Screen) {
  await fireEvent.press(screen.getByLabelText('Save edits'));
  await waitFor(() => expect(Alert.alert).toHaveBeenLastCalledWith('Saved', expect.any(String)));
}

/** Approve; when the screen asks about unsaved edits, answer with `choice`. */
async function approve(screen: Screen, choice?: 'Save and approve' | 'Discard and approve') {
  await fireEvent.press(screen.getByLabelText('Approve draft'));
  if (choice) await chooseAlert(choice);
  await waitFor(() => expect(delivered).not.toBeNull());
}

const row = (day: number, n: number) => (delivered as Delivered[])[day].rows[n];

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  stored = clone(SERVER_PAYLOAD);
  delivered = null;
  calls = [];
  mockGetDraft.mockImplementation(async () => ({ data: draftRow() }));
  mockEditDraft.mockImplementation(async (_id: string, patch: Record<string, unknown>) => {
    calls.push('edit');
    stored = { ...stored, ...clone(patch) } as Payload;
    return { data: draftRow() };
  });
  mockApproveDraft.mockImplementation(async () => {
    calls.push('approve');
    delivered = materialize(stored);
    return { data: { approvedAsId: 'plan-1', approvedType: 'WORKOUT_PROGRAM', assigned_count: delivered.length } };
  });
  mockRejectDraft.mockResolvedValue({ data: {} });
});

describe('AI-DRAFT-EDITS-M: every box a coach edits on an AI workout draft reaches the client', () => {
  it('E1 a saved sets edit is what the client gets at approve', async () => {
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.sets), '5');
    await save(screen);
    await approve(screen);
    expect(row(0, 0).sets).toBe(5);
  });

  it('E1b "Save and approve" sends the edit before approve and the client gets it', async () => {
    const screen = await openDraft();
    await type(screen.getByTestId(SQUAT.sets), '5');
    await approve(screen, 'Save and approve');
    expect(calls).toEqual(['edit', 'approve']);
    expect(row(1, 0).sets).toBe(5);
  });

  it('E2 reps: "8-10" reaches the client as 8 and the box shows the stored 8 after Save', async () => {
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.reps), '8-10');
    await save(screen);
    expect(valueOf(screen.getByTestId(BENCH.reps))).toBe('8');
    await approve(screen);
    expect(row(0, 0)).toMatchObject({ reps_or_duration_seconds: 8, unit: 'reps' });
  });

  it('E2s seconds: a timed row keeps seconds and takes the new time', async () => {
    const screen = await openDraft();
    expect(valueOf(screen.getByTestId(PLANK.reps))).toBe('45');
    await type(screen.getByTestId(PLANK.reps), '60');
    await save(screen);
    await approve(screen);
    expect(row(0, 1)).toMatchObject({ reps_or_duration_seconds: 60, unit: 'seconds' });
  });

  it('E2u a row saved before units keeps seconds when the coach rewrites its note', async () => {
    stored.days[0].exercises[1] = { ...stored.days[0].exercises[1], notes: 'SECONDS. Hold the line' };
    delete stored.days[0].exercises[1].unit;
    const screen = await openDraft();
    await type(byLabel(screen, PLANK.notes), 'Squeeze the glutes');
    await save(screen);
    await approve(screen);
    expect(row(0, 1)).toMatchObject({ notes: 'Squeeze the glutes', unit: 'seconds', reps_or_duration_seconds: 45 });
  });

  it('E2x a reps box with no number keeps the stored reps and shows them after Save', async () => {
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.reps), 'AMRAP');
    await save(screen);
    expect(valueOf(screen.getByTestId(BENCH.reps))).toBe('10');
    await approve(screen);
    expect(row(0, 0).reps_or_duration_seconds).toBe(10);
  });

  it('E3 an exercise note edit reaches the client, and a cleared note is cleared', async () => {
    const screen = await openDraft();
    await type(byLabel(screen, SQUAT.notes), 'Brace before each rep');
    await type(byLabel(screen, BENCH.notes), '');
    await save(screen);
    await approve(screen);
    expect(row(1, 0).notes).toBe('Brace before each rep');
    expect(row(0, 0).notes).toBeNull();
  });

  it('E4 the day focus reaches the client as the workout name', async () => {
    const screen = await openDraft();
    await type(screen.getAllByLabelText('Day 2 focus')[0], 'Legs and core');
    await save(screen);
    await approve(screen);
    expect(delivered?.[1].planName).toBe('Two weeks of upper and lower strength fo – Legs and core');
    expect(delivered?.[0].planName).toBe('Two weeks of upper and lower strength fo – Upper A');
  });

  it('E5 a renamed exercise reaches the client under the new name, without the old exercise\'s weight', async () => {
    const screen = await openDraft();
    await type(byLabel(screen, BENCH.name), 'Incline dumbbell press');
    await save(screen);
    expect(valueOf(byLabel(screen, BENCH.name))).toBe('Incline dumbbell press');
    await approve(screen);
    expect(row(0, 0)).toMatchObject({ exercise_external_id: 'incline-dumbbell-press', weight_lbs: null, sets: 3, reps_or_duration_seconds: 10 });
    expect(prettifyExerciseName(String(row(0, 0).exercise_external_id))).toBe('Incline Dumbbell Press');
  });

  it.each([
    ["Farmer's Walk", 'farmers-walk', 'Farmers Walk'], ['Child\u2019s Pose', 'childs-pose', "Child's Pose"],
    ["World's Greatest Stretch", 'worlds-greatest-stretch', "World's Greatest Stretch"],
  ])('E5a a name with an apostrophe, %s, reaches the client as the exercise of the list', async (typed, id, name) => {
    const screen = await openDraft();
    await type(byLabel(screen, BENCH.name), typed);
    await save(screen);
    await approve(screen);
    expect(row(0, 0)).toMatchObject({ exercise_external_id: id, weight_lbs: null });
    expect(prettifyExerciseName(String(row(0, 0).exercise_external_id))).toBe(name);
  });

  it('E5b only an apostrophe added to the name keeps the same exercise and its weight', async () => {
    stored.days[0].exercises[0] = { ...stored.days[0].exercises[0], exercise_external_id: 'farmers-walk', name: 'Farmers Walk' };
    const screen = await openDraft();
    await type(byLabel(screen, BENCH.name), "Farmer's Walk");
    await save(screen);
    await approve(screen);
    expect(row(0, 0)).toMatchObject({ exercise_external_id: 'farmers-walk', weight_lbs: 135 });
  });

  it('E5b2 a name the draft already had with an apostrophe is no new exercise: another edit keeps its id and its weight', async () => {
    stored.days[0].exercises[0] = { ...stored.days[0].exercises[0], exercise_external_id: 'seed:full-017', name: "Farmer's Walk" };
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.sets), '5');
    await save(screen);
    await approve(screen);
    expect(row(0, 0)).toMatchObject({ exercise_external_id: 'seed:full-017', weight_lbs: 135, sets: 5 });
  });

  it('E5c a name changed only in capitals or spaces keeps the same exercise and its weight', async () => {
    const screen = await openDraft();
    await type(byLabel(screen, SQUAT.name), '  back  SQUAT ');
    await save(screen);
    await approve(screen);
    expect(row(1, 0)).toMatchObject({ exercise_external_id: 'seed:back-squat', weight_lbs: 185 });
  });

  it('E5e a name box left empty keeps the exercise and shows its name after Save', async () => {
    const screen = await openDraft();
    await type(byLabel(screen, SQUAT.name), '   ');
    await save(screen);
    expect(valueOf(byLabel(screen, SQUAT.name))).toBe('Back squat');
    await approve(screen);
    expect(row(1, 0)).toMatchObject({ exercise_external_id: 'seed:back-squat', weight_lbs: 185 });
  });

  it('E6 RIR and RPE reach the client in the coach note, and a second save does not repeat them', async () => {
    let screen = await openDraft();
    await type(screen.getAllByLabelText('RIR')[BENCH.rir], '2');
    await type(screen.getAllByLabelText('RPE')[BENCH.rpe], '8');
    await type(byLabel(screen, BENCH.notes), 'Keep your back flat');
    await type(screen.getAllByLabelText('RPE')[SQUAT.rpe], '7');
    await save(screen);
    screen = await reopen();
    expect(valueOf(screen.getAllByLabelText('RIR')[BENCH.rir])).toBe('2');
    expect(valueOf(screen.getAllByLabelText('RPE')[BENCH.rpe])).toBe('8');
    expect(valueOf(byLabel(screen, BENCH.notes))).toBe('Keep your back flat');
    expect(valueOf(byLabel(screen, SQUAT.notes))).toBe('');
    await type(screen.getAllByLabelText('RIR')[BENCH.rir], '3');
    await save(screen);
    await approve(screen);
    expect(row(0, 0).notes).toBe('RIR 3 · RPE 8 · Keep your back flat');
    expect(row(1, 0).notes).toBe('RPE 7');
    expect(row(0, 1).notes).toBeNull();
  });

  it('E6c clearing RIR and RPE leaves the coach note as typed', async () => {
    let screen = await openDraft();
    await type(screen.getAllByLabelText('RIR')[BENCH.rir], '2');
    await save(screen);
    screen = await reopen();
    await type(screen.getAllByLabelText('RIR')[BENCH.rir], '');
    await save(screen);
    await approve(screen);
    expect(row(0, 0).notes).toBe('Pause on the chest');
  });

  it('E7 a week note is kept after Save and a fresh open, and reaches the client as the day note of every workout that week', async () => {
    let screen = await openDraft();
    await type(screen.getByLabelText('Week 2 notes'), '  Deload: lighter loads ');
    await save(screen);
    expect(stored.week_notes).toEqual([{ week: 2, notes: 'Deload: lighter loads' }]);
    screen = await reopen();
    expect(valueOf(screen.getByLabelText('Week 2 notes'))).toBe('Deload: lighter loads');
    expect(valueOf(screen.getByLabelText('Week 1 notes'))).toBe('');
    await type(screen.getByLabelText('Week 1 notes'), 'Easy week');
    await approve(screen, 'Save and approve');
    expect(calls).toEqual(['edit', 'edit', 'approve']);
    // Days in order: week 1 day 1, week 1 day 2, week 2 day 1.
    expect(delivered?.map((d) => d.client_note)).toEqual(['Easy week', 'Easy week', 'Deload: lighter loads']);
  });

  it('E7m the week notes box holds no more than the server keeps for a day note, so a typed week note always reaches the client', async () => {
    const screen = await openDraft();
    for (const label of ['Week 1 notes', 'Week 2 notes']) expect(screen.getByLabelText(label).props.maxLength).toBe(COACH_TEXT_MAX);
  });

  it('E8 a draft saved by today\'s app shows its saved edits and approve sends them first', async () => {
    stored = clone(LEGACY_PAYLOAD);
    const screen = await openDraft();
    expect(valueOf(screen.getByTestId(BENCH.sets))).toBe('5');
    expect(valueOf(screen.getAllByLabelText('Day 1 focus')[0])).toBe('Push');
    expect(valueOf(screen.getByLabelText('Week 1 notes'))).toBe('Easy week');
    await approve(screen);
    expect(calls).toEqual(['edit', 'approve']);
    expect(row(0, 0).sets).toBe(5);
    expect(delivered?.[0].planName).toBe('Two weeks of upper and lower strength fo – Push');
  });

  it('E2b "Save and approve" on a draft saved by today\'s app sends one edit, and the coach\'s new value wins', async () => {
    stored = clone(LEGACY_PAYLOAD);
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.sets), '6');
    await approve(screen, 'Save and approve');
    expect(calls).toEqual(['edit', 'approve']);
    expect(row(0, 0).sets).toBe(6);
  });

  it('E9 "Discard and approve" on a draft saved by today\'s app sends the saved edits, not the discarded one', async () => {
    stored = clone(LEGACY_PAYLOAD);
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.sets), '6');
    await approve(screen, 'Discard and approve');
    expect(calls).toEqual(['edit', 'approve']);
    expect(row(0, 0).sets).toBe(5);
  });

  it('E9n "Discard and approve" on a fresh draft sends no edit and the client gets the draft as made', async () => {
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.sets), '6');
    await approve(screen, 'Discard and approve');
    expect(calls).toEqual(['approve']);
    expect(delivered).toEqual(materialize(SERVER_PAYLOAD));
  });

  it('E10 when the saved edits cannot be sent, nothing is approved and the coach is told', async () => {
    stored = clone(LEGACY_PAYLOAD);
    mockEditDraft.mockRejectedValueOnce(new Error('No connection'));
    const screen = await openDraft();
    await fireEvent.press(screen.getByLabelText('Approve draft'));
    await waitFor(() => expect(Alert.alert).toHaveBeenLastCalledWith('Approve failed', expect.any(String)));
    expect(mockApproveDraft).not.toHaveBeenCalled();
    expect(valueOf(screen.getByTestId(BENCH.sets))).toBe('5');
  });

  it('E10r when approve fails after the saved edits went, trying again does not send them twice', async () => {
    stored = clone(LEGACY_PAYLOAD);
    mockApproveDraft.mockImplementationOnce(async () => { calls.push('approve'); throw new Error('No connection'); });
    const screen = await openDraft();
    await fireEvent.press(screen.getByLabelText('Approve draft'));
    await waitFor(() => expect(Alert.alert).toHaveBeenLastCalledWith('Approve failed', expect.any(String)));
    await approve(screen);
    expect(calls).toEqual(['edit', 'approve', 'approve']);
    expect(row(0, 0).sets).toBe(5);
  });

  it('E11 after one save a fresh open is not treated as an old draft: approve sends nothing more', async () => {
    stored = clone(LEGACY_PAYLOAD);
    let screen = await openDraft();
    await type(screen.getByTestId(SQUAT.sets), '2');
    await save(screen);
    screen = await reopen();
    expect(valueOf(screen.getByTestId(BENCH.sets))).toBe('5');
    expect(valueOf(screen.getByTestId(SQUAT.sets))).toBe('2');
    expect(valueOf(screen.getByLabelText('Week 1 notes'))).toBe('Easy week');
    await approve(screen);
    expect(calls).toEqual(['edit', 'approve']);
    expect(row(0, 0).sets).toBe(5);
    expect(row(1, 0).sets).toBe(2);
  });

  it('E12 what the coach did not touch reaches the client exactly as the AI made it', async () => {
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.sets), '4');
    await save(screen);
    await approve(screen);
    const expected = materialize(SERVER_PAYLOAD);
    expected[0].rows[0] = { ...expected[0].rows[0], sets: 4 };
    expect(delivered).toEqual(expected);
  });

  it('E14 a sets box left empty, zero or with a fraction keeps a whole number the server can store', async () => {
    const screen = await openDraft();
    await type(screen.getByTestId(BENCH.sets), '');
    await type(screen.getByTestId(SQUAT.sets), '0');
    await type(screen.getByTestId(PLANK.sets), '2.6');
    await save(screen);
    expect(valueOf(screen.getByTestId(BENCH.sets))).toBe('3');
    expect(valueOf(screen.getByTestId(SQUAT.sets))).toBe('4');
    expect(valueOf(screen.getByTestId(PLANK.sets))).toBe('3');
    await approve(screen);
    expect([row(0, 0).sets, row(0, 1).sets, row(1, 0).sets]).toEqual([3, 3, 4]);
  });
});
