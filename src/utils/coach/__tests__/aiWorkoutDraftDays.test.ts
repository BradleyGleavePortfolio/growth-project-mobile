/**
 * AI-DRAFT-EDITS-M: the helper's own edges (the screen cases are in
 * src/__tests__/aiDraftEditsReachClient.test.tsx).
 */
import { draftModel } from '../aiWorkoutDraftDays';

const row = (id: string, sets: number) => ({
  exercise_external_id: id, name: id, order: 1, sets, reps_or_duration_seconds: 10, unit: 'reps', notes: null,
});

describe('aiWorkoutDraftDays', () => {
  it('H1 days stored out of week order: the weeks show in order and saved edits land on the right day', () => {
    // Today's app showed (and saved) the weeks sorted by number, whatever the order of days.
    const model = draftModel({
      summary: 'Block',
      weeks: [
        { week: 1, days: [{ day: 1, focus: 'Week one', exercises: [{ name: 'b', sets: 7, reps: '10' }] }] },
        { week: 2, days: [{ day: 1, focus: 'Week two', exercises: [{ name: 'a', sets: 9, reps: '10' }] }] },
      ],
      days: [
        { week: 2, day: 1, name: 'W2', type: 'strength', exercises: [row('a', 3)] },
        { week: 1, day: 1, name: 'W1', type: 'strength', exercises: [row('b', 4)] },
      ],
    });
    expect(model.view.weeks.map((w) => w.week)).toEqual([1, 2]);
    expect(model.view.weeks[0].days[0].exercises[0]).toMatchObject({ name: 'b', sets: 7 });
    const days = model.pending?.days ?? [];
    expect(days[1]).toMatchObject({ week: 1, name: 'Week one', exercises: [expect.objectContaining({ exercise_external_id: 'b', sets: 7 })] });
    expect(days[0]).toMatchObject({ week: 2, name: 'Week two', exercises: [expect.objectContaining({ exercise_external_id: 'a', sets: 9 })] });
    expect(model.pending?.weeks).toBe(2);
  });

  it('H2 a draft without server days shows its weeks as before and has nothing to write back into', () => {
    const weeks = [{ week: 1, notes: '', days: [{ day: 1, focus: 'Upper', exercises: [{ name: 'Bench press', sets: 3, reps: '8-10' }] }] }];
    const model = draftModel({ title: 'Workout draft', summary: 'Upper body', weeks });
    expect(model).toEqual({ view: { title: 'Workout draft', summary: 'Upper body', weeks }, days: null, pending: null });
  });

  it('H2b an empty days list beside a weeks list still shows the weeks', () => {
    const weeks = [{ week: 1, notes: 'Easy', days: [{ day: 1, focus: 'Upper', exercises: [{ name: 'Bench press', sets: 3, reps: '8' }] }] }];
    const model = draftModel({ summary: 'Upper body', days: [], weeks });
    expect(model.view.weeks).toEqual(weeks);
    expect(model.days).toBeNull();
    expect(model.pending).toBeNull();
  });
});
