/**
 * LINE-ON-M: the chips of the list of exercises stand still while the list goes down. An iPhone draws the list until it is off the
 * screen, so the chip the client tapped must not jump beside "All" at the moment an exercise is chosen.
 */
import React from 'react';
import { render, screen } from '@testing-library/react-native';
import { MUSCLES } from '../ExerciseImage';
import { ExercisePicker, type ExercisePickerProps } from '../ExercisePicker';

// The window as an iPhone draws it on its way down: `visible` is already false, and it is still there.
jest.mock('react-native/Libraries/Modal/Modal', () => {
  const { View } = jest.requireActual('react-native');
  const { createElement } = jest.requireActual('react');
  return { __esModule: true, default: ({ children }: { children: unknown }) => createElement(View, null, children) };
});

const list = (more: Partial<ExercisePickerProps>) => (
  <ExercisePicker
    open swapping={false} searchQuery="" selectedMuscle="All" filteredExercises={[]} onSearch={jest.fn()} onMuscle={jest.fn()} onPick={jest.fn()} onClose={jest.fn()}
    colors={{} as ExercisePickerProps['colors']} styles={{} as ExercisePickerProps['styles']} {...more}
  />
);
const WORDS = MUSCLES.map((m) => m.charAt(0).toUpperCase() + m.slice(1));
const chips = () => screen.getAllByText(new RegExp(`^(${WORDS.join('|')})$`)).map((one) => one.props.children as string);

it('a chip that is tapped stays in its place, also while the list goes down', async () => {
  const view = await render(list({ open: false }));
  await view.rerender(list({}));
  expect(chips()).toEqual(WORDS);
  await view.rerender(list({ selectedMuscle: 'legs' }));
  expect(chips()).toEqual(WORDS);
  await view.rerender(list({ selectedMuscle: 'legs', open: false }));
  expect(chips()).toEqual(WORDS);
});

it('a list that opens on a muscle has its chip beside All until it is gone', async () => {
  const view = await render(list({ open: false }));
  const beside = ['All', 'Legs', ...WORDS.filter((word) => !['All', 'Legs'].includes(word))];
  await view.rerender(list({ selectedMuscle: 'legs' }));
  expect(chips()).toEqual(beside);
  await view.rerender(list({ selectedMuscle: 'chest' }));
  await view.rerender(list({ selectedMuscle: 'chest', open: false }));
  expect(chips()).toEqual(beside);
});
