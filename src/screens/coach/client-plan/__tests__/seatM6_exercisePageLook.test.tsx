/**
 * BUILDER-ROWS-0-M: the page of one exercise is cut in two. The look draws what it is given and says what was tapped; whose
 * exercise it is only its owner knows. That a client's day stays as it was is held by planExercisePage.test.tsx and
 * planExerciseLayout.test.tsx, which are not changed.
 */
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ExercisePageLook } from '../PlanExercisePageM6';
import { blocksIn, moveIn, type Way } from '../planDraftM6';

const look = (more: object = {}) => ({
  id: 'any-exercise', title: 'Full body A', under: 'Under the title', letter: 'C', name: 'Bench press', rounds: null, clientFirst: null, place: 'Exercise 3 of 5', remove: 'Take it out',
  row: { sets: 3, reps_or_duration_seconds: 6, unit: 'reps' as const, weight_lbs: 155, rest_seconds: 120 },
  note: { value: 'Elbows tucked', max: 7, label: 'A label', spoken: 'A spoken name', example: 'An example' }, can: { up: true, down: false },
  onChange: jest.fn(), onNote: jest.fn(), onMove: jest.fn(), onSwap: jest.fn(), onRemove: jest.fn(), onClose: jest.fn(), ...more,
});
const show = async (props: ReturnType<typeof look>) => {
  await render(<QueryClientProvider client={new QueryClient()}><ExercisePageLook {...props} /></QueryClientProvider>);
  await screen.findByTestId('any-exercise-done');
};
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));

it('the look says each change once, as it was tapped or typed, and keeps none of it', async () => {
  const props = look();
  await show(props);
  await press('Increase sets'); await press('Seconds'); await press('Increase load'); await press('Decrease rest');
  await fireEvent.changeText(screen.getByLabelText('Load in pounds'), '');
  expect(props.onChange.mock.calls).toEqual([[{ sets: 4 }], [{ unit: 'seconds' }], [{ weight_lbs: 160 }], [{ rest_seconds: 105 }], [{ weight_lbs: 0 }]]);
  expect(screen.getByLabelText('Sets').props.value).toBe('3'); // it shows what it is given, not what was tapped
  await fireEvent.changeText(screen.getByTestId('any-exercise-note'), 'Slow');
  await press('Move up'); await press('Move down'); await fireEvent.press(screen.getByText('Take it out')); await press('Done');
  expect([props.onNote.mock.calls, props.onMove.mock.calls]).toEqual([[['Slow']], [['up']]]);
  expect([props.onRemove, props.onClose].map((f) => f.mock.calls.length)).toEqual([1, 1]);
});
it('its words are the ones it is given; what is not given is not there', async () => {
  await show(look({ rounds: 4, mark: { shown: 'A mark', spoken: 'a mark' } }));
  for (const words of ['Full body A', 'Under the title', 'A label', 'Rounds', 'Exercise 3 of 5', 'A mark', 'Take it out']) expect(screen.getByText(words)).toBeTruthy();
  expect(screen.getByLabelText('A spoken name').props).toMatchObject({ value: 'Elbows tucked', maxLength: 7, placeholder: 'An example' });
  expect(screen.getByTestId('any-exercise-sees').props.accessibilityLabel).toBe('Your client sees, C, Bench press, Superset \u00b7 4 rounds, 3 sets of 6, 155 pounds, a mark');
  await act(async () => { screen.unmount(); });
  await show(look({ under: null, place: null, remove: null }));
  expect(['Under the title', 'Exercise 3 of 5', 'Take it out'].filter((words) => screen.queryByText(words))).toEqual([]);
});

it('any rows with a superset stand in blocks and move as blocks: inside one past the next row, at its edge the whole of it', () => {
  const rows = [['a', null], ['b', 'g'], ['c', 'g'], ['d', 'h'], ['e', 'h'], ['f', null]].map(([id, superset_group_id]) => ({ id, superset_group_id }));
  const ids = (list: { id: string | null }[]) => list.map((r) => r.id).join('');
  const move = (id: string, way: Way) => ids(moveIn(rows, (r) => r.id === id, way));
  expect(blocksIn(rows).map(ids)).toEqual(['a', 'bc', 'de', 'f']);
  expect([move('b', 'down'), move('c', 'down'), move('d', 'up'), move('a', 'down'), move('a', 'up'), move('gone', 'up')]).toEqual(['acbdef', 'adebcf', 'adebcf', 'bcadef', 'abcdef', 'abcdef']);
  expect(ids(rows)).toBe('abcdef');
});
