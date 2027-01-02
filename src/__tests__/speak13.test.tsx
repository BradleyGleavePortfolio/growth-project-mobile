/**
 * SPEAK-13: what TalkBack and VoiceOver say and reach. VoiceOver goes into nothing that stands inside one spoken element, so
 * a button in there needs an action of that element, or a place beside it.
 */
import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AlertRow from '../components/command-center/AlertRow';
import CoachLtvDashboard from '../components/command-center/CoachLtvDashboard';
import ManualFoodEntryForm from '../components/log/ManualFoodEntryForm';
import RomanAdjustmentCard from '../components/roman/adjust/RomanAdjustmentCard';
import { ExercisePicker, type ExercisePickerProps } from '../screens/client/active-workout/ExercisePicker';

type El = { props: Record<string, unknown>; parent: El | null };
/** Is it inside an element that is spoken as one? */
const closedIn = (el: unknown): boolean => {
  for (let up = (el as El).parent; up; up = up.parent) if (up.props.accessible === true) return true;
  return false;
};

it('an alert can be dismissed from its own row, for a reader that does not go into it', async () => {
  const onDismiss = jest.fn();
  const row = { clientName: 'Maya Lee', message: 'No check-in for 9 days.', onPress: jest.fn(), testID: 'row' };
  const u = await render(<AlertRow {...row} onDismiss={onDismiss} />);
  expect(u.getByTestId('row').props.accessibilityActions).toEqual([{ name: 'dismiss', label: 'Dismiss alert for Maya Lee' }]);
  await fireEvent(u.getByTestId('row'), 'accessibilityAction', { nativeEvent: { actionName: 'dismiss' } });
  expect([onDismiss.mock.calls.length, row.onPress.mock.calls.length]).toEqual([1, 0]);
  await u.rerender(<AlertRow {...row} />);
  expect(u.getByTestId('row').props.accessibilityActions).toBeUndefined();
});

it('Retry of the client value numbers stands beside the words that say what went wrong', async () => {
  const u = await render(<CoachLtvDashboard apiGet={async () => { throw new Error('offline'); }} inlineMode />);
  const retry = await waitFor(() => u.getByLabelText('Retry loading LTV metrics'));
  expect(closedIn(retry)).toBe(false);
  expect(u.getByRole('alert').props.children).toEqual(expect.any(String));
});

it('every box of a typed food says what it is for, also once it is filled', async () => {
  const fields = { foodName: 'Shake', calories: '180', protein: '30', carbs: '12', fat: '3', quantity: '1', unit: 'serving' };
  const u = await render(<ManualFoodEntryForm fields={fields} onFieldChange={jest.fn()} onBack={jest.fn()} onSubmit={jest.fn()} />);
  expect(['Food name', 'Calories', 'Protein (g)', 'Carbs (g)', 'Fat (g)', 'Portion quantity', 'Unit'].map((name) => u.getByLabelText(name).props.value))
    .toEqual(['Shake', '180', '30', '12', '3', '1', 'serving']);
});

it('the list of exercises: its box and its cross have names, and the muscle that is chosen is said', async () => {
  const onSearch = jest.fn();
  const u = await render(
    <ExercisePicker
      open swapping={false} searchQuery="row" selectedMuscle="back" filteredExercises={[]} onSearch={onSearch} onMuscle={jest.fn()} onPick={jest.fn()} onClose={jest.fn()}
      colors={{} as ExercisePickerProps['colors']} styles={{} as ExercisePickerProps['styles']}
    />,
  );
  expect(u.getByLabelText('Search exercises').props.value).toBe('row');
  await fireEvent.press(u.getByLabelText('Clear search'));
  expect(onSearch).toHaveBeenCalledWith('');
  expect(u.getByRole('button', { name: 'Back', selected: true })).toBeTruthy();
  expect(u.getByRole('button', { name: 'Legs', selected: false }).props.hitSlop).toEqual({ top: 4, bottom: 4 }); // 36 high, 44 to touch
});

it("the choices on Roman's suggestion are 44 to touch, and the one that is on is said", async () => {
  const change = { volume_pct: 15, sets_before: 18, sets_after: 15, exercises: [{ order: 0, exercise_external_id: 'back-squat', sets_before: 5, sets_after: 4 }] };
  const u = await render(
    <RomanAdjustmentCard
      proposal={{
        id: 'p1', status: 'pending', severity: 'moderate', roman_text: 'Shall I trim it?', client: { id: 'c1', first_name: 'Maya' },
        workout: { assignment_id: 'a1', plan_name: 'Lower Body A', scheduled_for: '2026-10-03T16:00:00Z' }, signals: [], proposed_change: change,
        applied_change: null, exercise_names: {}, created_at: '2026-10-02T15:00:00Z', decided_at: null, undo_until: null,
      }}
      onSettled={jest.fn()} onChanged={jest.fn()} deps={{ now: () => Date.parse('2026-10-02T16:00:00Z') }}
    />,
  );
  await fireEvent.press(u.getByTestId('roman-adjust-card-edit-open'));
  await fireEvent.press(u.getByTestId('roman-adjust-card-pct-25'));
  expect(u.getByRole('radio', { name: '25%', checked: true }).props.hitSlop).toEqual({ top: 4, bottom: 4 });
  expect(u.getAllByRole('radio', { checked: false }).length).toBeGreaterThan(0);
  await fireEvent.press(u.getByTestId('roman-adjust-card-cancel'));
  await fireEvent.press(u.getByTestId('roman-adjust-card-dismiss'));
  expect(u.getAllByTestId(/^roman-adjust-card-reason-/).every((one) => JSON.stringify(one.props.hitSlop) === '{"top":4,"bottom":4}')).toBe(true);
});
