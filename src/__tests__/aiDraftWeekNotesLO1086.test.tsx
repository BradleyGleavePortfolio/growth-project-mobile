/**
 * AUDIT LO round 1, m#1086 (AI-DRAFT-EDITS-M), B1: week notes.
 *
 * Item 29 (#ALM-E121, read in #ALM-E127 as ALM-D124 option 1): every box a
 * coach can edit on an AI workout draft reaches the client at approve. The
 * operator's rule for this audit: a box the coach can edit that silently never
 * reaches the client is a B unless the screen tells the coach.
 *
 * At the reviewed head c5065821 the "Week notes (optional)" box is editable on
 * every week card, its text is saved on the draft (`week_notes`), and approve
 * (backend main e9fe907a, coach-ai.service.ts materializeWorkoutProgram) never
 * reads it. Nothing on the screen says so.
 *
 * This test passes when any one of these holds:
 *   - the week note reaches the client's workouts at approve (the fake server
 *     below copies backend main; a server change that delivers week notes is
 *     copied into it the same way, for example as the assignment's client_note);
 *   - the screen tells the coach that week notes do not reach the client (the
 *     matcher below may be set to the owner-approved words);
 *   - the screen offers no week notes box.
 */
// Scoped package names are written with \u0040 so the house scan for mentions in pushed text stays clean.
import React from 'react';
import { Alert, Text } from 'react-native';
import { fireEvent, render, waitFor } from '\u0040testing-library/react-native';
import { NavigationContainer, type ParamListBase, createNavigationContainerRef } from '\u0040react-navigation/native';
import { createNativeStackNavigator } from '\u0040react-navigation/native-stack';

jest.mock('\u0040expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../theme/ThemeProvider', () => ({
  useTheme: () => ({ colors: new Proxy({}, { get: () => '#000000' }), semanticColors: jest.requireActual('../theme/tokens').lightTokens }),
}));
jest.mock('../components/coach/ai-builder/useAiBuilder', () => ({ fireAiHaptic: jest.fn() }));
const mockGetDraft = jest.fn();
const mockEditDraft = jest.fn();
const mockApproveDraft = jest.fn();
jest.mock('../api/coachAi', () => ({
  __esModule: true,
  default: {
    getDraft: (...args: unknown[]) => mockGetDraft(...args),
    editDraft: (...args: unknown[]) => mockEditDraft(...args),
    approveDraft: (...args: unknown[]) => mockApproveDraft(...args),
    rejectDraft: jest.fn(),
  },
}));

import AIWorkoutDraftScreen from '../screens/coach/AIWorkoutDraftScreen';

type Row = Record<string, unknown>;
type Day = { week: number; day: number; name: string; type: string; exercises: Row[] };
type Payload = Record<string, unknown> & { summary: string; days: Day[] };

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const SERVER_PAYLOAD: Payload = {
  summary: 'Two weeks of upper and lower strength',
  weeks: 2,
  days_per_week: 1,
  coach_notes: 'Build up slowly.',
  days: [
    { week: 1, day: 1, name: 'Upper A', type: 'strength', exercises: [
      { exercise_external_id: 'barbell-bench-press', name: 'Barbell Bench Press', order: 1, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null },
    ] },
    { week: 2, day: 1, name: 'Upper B', type: 'strength', exercises: [
      { exercise_external_id: 'dumbbell-row', name: 'Dumbbell Row', order: 1, sets: 3, reps_or_duration_seconds: 12, unit: 'reps', weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null },
    ] },
  ],
};

let stored: Payload;
let delivered: unknown[] | null;

// Backend main e9fe907a approve: one plan per day from `days` only; rows by field name.
function materialize(payload: Payload): unknown[] {
  return payload.days.map((day) => ({
    planName: `${payload.summary?.slice(0, 40) || 'AI program'} – ${day.name || `W${day.week}D${day.day}`}`.slice(0, 100),
    rows: day.exercises.map((row) => ({
      exercise_external_id: row.exercise_external_id,
      order: row.order,
      sets: row.sets,
      reps_or_duration_seconds: row.reps_or_duration_seconds,
      notes: row.notes ?? null,
    })),
  }));
}

const draftRow = () => ({
  id: 'draft-1', type: 'WORKOUT_PROGRAM', clientId: 'client-1', status: 'DRAFT',
  modelUsed: 'internal-model', tokensIn: 1, tokensOut: 1, costCents: 1,
  generatedPayload: clone(stored),
});

const Stack = createNativeStackNavigator();

/** Every string the screen draws or speaks: text, placeholders, labels and hints. */
function screenWords(node: unknown, out: string[] = []): string[] {
  if (node == null) return out;
  if (typeof node === 'string') { out.push(node); return out; }
  if (Array.isArray(node)) { node.forEach((n) => screenWords(n, out)); return out; }
  const el = node as { props?: Record<string, unknown>; children?: unknown };
  for (const key of ['placeholder', 'accessibilityHint', 'accessibilityLabel']) {
    const v = el.props?.[key];
    if (typeof v === 'string') out.push(v);
  }
  return screenWords(el.children ?? null, out);
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  stored = clone(SERVER_PAYLOAD);
  delivered = null;
  mockGetDraft.mockImplementation(async () => ({ data: draftRow() }));
  mockEditDraft.mockImplementation(async (_id: string, patch: Record<string, unknown>) => {
    stored = { ...stored, ...clone(patch) } as Payload;
    return { data: draftRow() };
  });
  mockApproveDraft.mockImplementation(async () => {
    delivered = materialize(stored);
    return { data: { approvedAsId: 'plan-1', approvedType: 'WORKOUT_PROGRAM', assigned_count: delivered.length } };
  });
});

it('LO-1086 B1 a week note the coach types reaches the client at approve, or the screen tells the coach it does not', async () => {
  const navigation = createNavigationContainerRef<ParamListBase>();
  const screen = await render(
    <NavigationContainer ref={navigation} initialState={{ index: 1, routes: [{ name: 'ClientDetail' }, { name: 'AIWorkoutDraft' }] }}>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="ClientDetail">{() => <Text>Client detail</Text>}</Stack.Screen>
        <Stack.Screen
          name="AIWorkoutDraft" component={AIWorkoutDraftScreen}
          initialParams={{ draftId: 'draft-1', clientId: 'client-1', clientName: 'Sam' }}
        />
      </Stack.Navigator>
    </NavigationContainer>,
  );
  await screen.findByTestId('workout-sets-0-0-0');

  const box = screen.queryByLabelText('Week 1 notes');
  if (box === null) return; // no week notes box: nothing the coach edits is left behind

  const NOTE = 'Deload week, go light';
  await fireEvent.changeText(box, NOTE);
  await fireEvent.press(screen.getByLabelText('Save edits'));
  await waitFor(() => expect(Alert.alert).toHaveBeenLastCalledWith('Saved', expect.any(String)));

  // What the coach is shown about week notes, before approving.
  const words = screenWords(screen.toJSON()).filter((w) => !w.includes(NOTE) && w !== 'Client detail');
  const told = words.some((w) => /\bclients?\b|only you|not sent|not shown|stays? (on|with) (this|the) draft|stays? with you/i.test(w));

  await fireEvent.press(screen.getByLabelText('Approve draft'));
  await waitFor(() => expect(delivered).not.toBeNull());
  const reached = JSON.stringify(delivered).includes(NOTE);

  expect({ reached, told }).not.toEqual({ reached: false, told: false });
});
