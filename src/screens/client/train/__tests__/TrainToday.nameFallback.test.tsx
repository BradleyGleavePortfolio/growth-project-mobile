/**
 * FIX-1092-1 item (d) (m#1092 NAME-FALLBACK-M, AUDIT LS round 1 C1): the Train day's note-author line. A coach's
 * note on today's workout is signed with the first word of the saved name of the coach who set it (TrainToday
 * `author`), which also leads "<coach> adjusted today's workout." and each block's "Changed by <coach>". When that
 * saved name is an address, none of these lines may draw it: the note shows unsigned with no avatar letter, and the
 * lines keep their existing words ("Your coach adjusted today's workout.", "Changed by your coach").
 */
import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { getTodayString } from '../../../../utils/date';
import { TrainDay, type TrainWorkout } from '../TrainToday';

jest.mock('@react-navigation/native', () => {
  const ReactLib = jest.requireActual('react');
  return {
    useNavigation: () => ({ navigate: jest.fn() }),
    useFocusEffect: (cb: () => undefined | (() => void)) => {
      // eslint-disable-next-line react-hooks/exhaustive-deps
      ReactLib.useEffect(() => cb(), []);
    },
  };
});
let mockCoachName = 'Sam Rivera';
jest.mock('../../../../hooks/useCalendar', () => ({
  useMyCoaches: (on: boolean) => ({ data: on ? [{ coach_id: 'coach', name: mockCoachName }] : undefined }),
}));
jest.mock('../../../../hooks/useExerciseNames', () => ({ useExerciseNames: () => ({ names: { squat: 'Back squat', bench: 'Bench press' }, loading: false }) }));
jest.mock('../../../../storage/activeWorkoutSession', () => ({ loadActiveWorkoutSession: async () => null }));
jest.mock('@expo-google-fonts/cormorant-garamond', () => ({ CormorantGaramond_400Regular_Italic: 1, useFonts: () => [true] }));

const today = getTodayString();
const row = (order: number, id: string, extra: Record<string, unknown> = {}) => ({
  exercise_external_id: id, order, sets: 4, reps_or_duration_seconds: 5, weight_lbs: 185, rest_seconds: 90, superset_group_id: null, notes: null, ...extra,
});
const workout = {
  id: 'a1', workout_plan_id: 'p1', client_id: 'c1', assigned_by_coach_id: 'coach', scheduled_for: `${today}T12:00:00`, completed_at: null,
  post_rpe: null, post_notes: null, snapshot_source: true, snapshot: { plan_name: 'Full body A', plan_type: 'strength' },
  workout_plan: { id: 'p1', name: 'Full body A', type: 'strength', duration_estimate_minutes: 55, exercises: [] },
  exercises: [row(1, 'squat'), row(2, 'bench', { sets: 3, weight_lbs: 155 })],
  client_note: 'Pause at the bottom of every squat.',
  roman_adjusted_sets: [{ order: 2, sets: 3, sets_before: 4, client_reason: null }],
} as unknown as TrainWorkout;

const day = () => render(
  <TrainDay workout={workout} hasAny state="ready" coachless={false} coachId="coach" userId="c1" onStart={jest.fn()} onRetry={jest.fn()} today={today} />,
);

describe("FIX-1092-1 (d): the Train day's note author never names a coach saved as an address", () => {
  it.each(['coach.sam@example.org', 'x7k2q9@privaterelay.example.org'])(
    'a coach saved as "%s": the note is unsigned and the change lines say "your coach"',
    async (saved) => {
      mockCoachName = saved;
      const view = await day();
      await waitFor(() => expect(view.getByText('Pause at the bottom of every squat.')).toBeTruthy());
      expect(view.queryByTestId('train-coach-note-author')).toBeNull();
      expect(view.getByTestId('train-adjusted-lead').props.children).toBe("Your coach adjusted today's workout.");
      expect(view.getByTestId('train-block-B-adjusted').props.children).toBe('Changed by your coach · 3 sets, was 4');
      expect(view.queryByText(/@/)).toBeNull();
      expect(view.queryByText(saved.charAt(0).toUpperCase())).toBeNull(); // no avatar letter from the address
    },
  );

  it('control: a real saved name signs the note and the change lines', async () => {
    mockCoachName = 'Sam Rivera';
    const view = await day();
    await waitFor(() => expect(view.getByTestId('train-coach-note-author').props.children).toBe('Sam'));
    expect(view.getByTestId('train-adjusted-lead').props.children).toBe("Sam adjusted today's workout.");
    expect(view.getByTestId('train-block-B-adjusted').props.children).toBe('Changed by Sam · 3 sets, was 4');
  });
});
