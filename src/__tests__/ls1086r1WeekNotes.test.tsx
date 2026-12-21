/**
 * LS-1086 round 1, B1 (seat LS, AI-DRAFT-EDITS-M at c5065821).
 *
 * #ALM-E127 reading 4: every box a coach can edit on an AI workout draft
 * reaches the client at approve. The draft screen shows an editable
 * "Week notes (optional)" box for every week. At c5065821 its text is saved
 * as `week_notes` on the draft only: approve (backend main e9fe907a,
 * coach-ai.service.ts materializeWorkoutProgram) reads `days` only, so the
 * client never gets it, and nothing on the screen tells the coach.
 *
 * This test passes when any one of these holds:
 *   - the week note reaches the client's workouts for that week (a plan name
 *     or a row note carries it), or
 *   - the screen tells the coach the week note is not sent to the client, or
 *   - the week notes box is gone.
 *
 * The fake server copies the backend at e9fe907a (edit merges top-level
 * keys; approve reads `days`), the same way the PR's own
 * aiDraftEditsReachClient.test.tsx does, plus b#1302 (FIX-1086-1 round 1):
 * approve copies each week's note into that week's assignments as the coach's
 * day note (client_note).
 */
import React from 'react';
import { Alert, Text } from 'react-native';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { createNavigationContainerRef, NavigationContainer, type ParamListBase } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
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
type Delivered = { planName: string; client_note: string | null; rows: Row[] };

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const SERVER_PAYLOAD: Payload = {
  summary: 'Two weeks of upper and lower strength for a returning lifter',
  weeks: 2,
  days_per_week: 1,
  coach_notes: 'Build up slowly.',
  days: [
    { week: 1, day: 1, name: 'Upper A', type: 'strength', exercises: [
      { exercise_external_id: 'barbell-bench-press', name: 'Barbell Bench Press', order: 1, sets: 3, reps_or_duration_seconds: 10, unit: 'reps', weight_lbs: 135, rest_seconds: 90, superset_group_id: null, notes: 'Pause on the chest' },
    ] },
    { week: 2, day: 1, name: 'Upper B', type: 'strength', exercises: [
      { exercise_external_id: 'dumbbell-row', name: 'Dumbbell Row', order: 1, sets: 3, reps_or_duration_seconds: 12, unit: 'reps', weight_lbs: null, rest_seconds: 90, superset_group_id: null, notes: null },
    ] },
  ],
};

let stored: Payload;
let delivered: Delivered[] | null;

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

// backend main e9fe907a materializeWorkoutProgram: one plan per entry of `days`; with b#1302 each
// assignment also carries its week's note.
function materialize(payload: Payload): Delivered[] {
  const weekNotes = weekNotesOf(payload);
  return payload.days.map((day) => ({
    planName: `${payload.summary?.slice(0, 40) || 'AI program'} – ${day.name || `W${day.week}D${day.day}`}`.slice(0, 100),
    // b#1302: the assignment's coach day note is its week's note (week_index + 1 is the day's week).
    client_note: weekNotes.get(Math.max(0, Math.trunc(Number(day.week) || 1) - 1) + 1) ?? null,
    rows: day.exercises.map((row) => ({
      exercise_external_id: row.exercise_external_id,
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

// Words that tell the coach the week note stays with them (not sent to, seen by or shown to the client).
const TELLS_COACH = /(only you|\b(not|never)\b[^.]{0,60}\b(client|sent|shared|see|seen|shown|reach)|client[^.]{0,40}\b(not|never|n't)\b|n't[^.]{0,40}\b(client|sent|see|shown|reach))/i;

describe('LS-1086 r1 B1: the week notes box', () => {
  it('B1 a week note the coach types reaches the client at approve, or the screen tells the coach it will not', async () => {
    const screen = await openDraft();
    const box = screen.queryByLabelText('Week 2 notes');
    if (box === null) {
      // The box was taken off the screen: there is no week note to lose.
      expect(screen.queryAllByPlaceholderText(/week notes/i)).toHaveLength(0);
      return;
    }
    const note = 'Deload week: lighter loads';
    await fireEvent.changeText(box, note);
    await fireEvent.press(screen.getByLabelText('Approve draft'));
    const calls = jest.mocked(Alert.alert).mock.calls;
    const saveAndApprove = calls[calls.length - 1]?.[2]?.find((item) => item.text === 'Save and approve');
    expect(saveAndApprove).toBeDefined();
    await act(async () => { await saveAndApprove?.onPress?.(); });
    await waitFor(() => expect(delivered).not.toBeNull());

    const reachedClient = JSON.stringify(delivered).includes(note);
    const toldCoach = [
      screen.queryAllByText(TELLS_COACH),
      screen.queryAllByPlaceholderText(TELLS_COACH),
      screen.queryAllByHintText(TELLS_COACH),
      screen.queryAllByLabelText(TELLS_COACH),
    ].some((found) => found.length > 0);

    expect({ weekNoteReachedClient: reachedClient, screenToldCoach: toldCoach }).not.toEqual({
      weekNoteReachedClient: false,
      screenToldCoach: false,
    });
  });
});
