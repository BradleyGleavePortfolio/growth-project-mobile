/**
 * @jest-environment ./src/__tests__/helpers/lsWorkoutPacific187.cjs
 *
 * LO-917 B1 (agent 189, Opus lens of m#917 @ 7671c9f4): scheduled_for is a
 * timestamp on the server (ClientWorkoutAssignment.scheduled_for DateTime, no
 * @db.Date). Some writers store a calendar day (assignPlan with YYYY-MM-DD ->
 * UTC midnight; program-library startDateToInstant -> 12:00 UTC), but a
 * package purchase stores the moment it fired: WorkoutAssetResolver
 * scheduled_for = new Date(Date.now()), and ProgramDeliveryService
 * startAt = now, each day = startAt + n days. The coach's week view
 * (coach.service clientWeek) buckets those in the client's zone. Reading the
 * UTC date part as the day moves every evening purchase in the US to the
 * next day.
 */
import { assignmentDay } from '../utils/workout/workoutDay';
import { movementsDial } from '../components/home/rings/movements';

it('LO-917 B1: a package workout bought Monday 18:30 Pacific counts on Monday, as the coach week sees it', () => {
  expect(new Date('2026-10-27T01:30:00.000Z').getTimezoneOffset()).toBe(420);
  // Calendar-day writers keep their day (green at the head already).
  expect(assignmentDay({ scheduled_for: '2026-10-26' })).toBe('2026-10-26');
  expect(assignmentDay({ scheduled_for: '2026-10-26T00:00:00.000Z' })).toBe('2026-10-26');
  expect(assignmentDay({ scheduled_for: '2026-10-26T12:00:00.000Z' })).toBe('2026-10-26');
  // Package purchase, Monday 26 Oct 18:30 PDT = 27 Oct 01:30 UTC.
  expect(assignmentDay({ scheduled_for: '2026-10-27T01:30:00.000Z' })).toBe('2026-10-26');
});

it('LO-917 B1: Home counts a package workout bought Sunday evening on that Sunday', () => {
  // Sunday 25 Oct, bought 19:00 PDT = 26 Oct 02:00 UTC.
  const rows = { snapshot_source: true, exercises: [{ exercise_external_id: 'bench-press', order: 1, sets: 3, reps_or_duration_seconds: 8 }] };
  const home = (scheduled_for: string, today: string) =>
    movementsDial({ today, assignments: [{ ...rows, id: 'a', scheduled_for, completed_at: null }] as never, history: [], active: null, unsent: [] }).value;
  expect(home('2026-10-25T00:00:00.000Z', '2026-10-25')).toBe('0 of 1');
  expect(home('2026-10-26T02:00:00.000Z', '2026-10-25')).toBe('0 of 1');
  expect(home('2026-10-26T02:00:00.000Z', '2026-10-26')).toBe('0');
});
