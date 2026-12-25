import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { useTheme } from '../../../../theme/ThemeProvider';
import { lightTokens } from '../../../../theme/tokens';
import { MoodEnergyPicker } from '../MoodEnergyPicker';
import { ENERGY_LABELS, MOOD_LABELS } from '../constants';
import { makeStyles } from '../styles';

jest.mock('@expo/vector-icons', () => ({
  Ionicons: ({ name }: { name: string }) =>
    require('react').createElement(require('react-native').Text, { testID: `icon-${name}` }),
}));
jest.mock('../../../../hooks/useIdentity', () => ({ useFoundingNumber: () => ({ data: null }) }));

it('keeps every check-in action with a single readable word per mood choice', async () => {
  const setMood = jest.fn(), setEnergy = jest.fn(), setSleepHours = jest.fn(), setNotes = jest.fn();
  function Picker() {
    const { semanticColors } = useTheme();
    return <MoodEnergyPicker mood={3} setMood={setMood} energy={3} setEnergy={setEnergy}
      sleepHours={7} setSleepHours={setSleepHours} notes="" setNotes={setNotes}
      sc={semanticColors} styles={makeStyles(semanticColors)} />;
  }
  const view = await render(<Picker />);
  // The chosen answer is told to a screen reader, not only filled: the third of five in both rows, and no other.
  for (const words of [MOOD_LABELS, ENERGY_LABELS]) {
    expect([1, 2, 3, 4, 5].map((n) => view.getByLabelText(words[n]).props.accessibilityState)).toEqual([1, 2, 3, 4, 5].map((n) => ({ checked: n === 3 })));
  }
  for (let value = 1; value <= 5; value += 1) {
    const label = view.getByText(MOOD_LABELS[value]);
    expect(label.props.style).toEqual(expect.arrayContaining([expect.objectContaining({
      fontSize: 15, textTransform: 'none', letterSpacing: 0,
    })]));
    // "Exhausted" / "Energized" are wider than a fifth of a 360 pt screen: the row wraps, and a phone never picks their size.
    for (const word of [MOOD_LABELS[value], ENERGY_LABELS[value]]) {
      expect([view.getByText(word).props.adjustsFontSizeToFit, view.getByText(word).props.numberOfLines]).toEqual([undefined, 1]);
    }
    await fireEvent.press(label);
    expect(setMood).toHaveBeenLastCalledWith(value);
    await fireEvent.press(view.getByText(ENERGY_LABELS[value]));
    expect(setEnergy).toHaveBeenLastCalledWith(value);
  }
  for (const retired of ['low', 'off', 'flat', 'good', 'strong']) expect(view.queryByText(retired)).toBeNull();
  await fireEvent.press(view.getByTestId('icon-remove'));
  expect(setSleepHours.mock.calls[0][0](7)).toBe(6.5);
  await fireEvent.press(view.getByTestId('icon-add'));
  expect(setSleepHours.mock.calls[1][0](7)).toBe(7.5);
  await fireEvent.changeText(view.getByPlaceholderText('Anything worth noting about today'), 'Steady');
  expect(setNotes).toHaveBeenCalledWith('Steady');
});

it('CHECKIN-FINISH-M: with nothing chosen no answer is checked, the hours are a quiet dash, and either button starts at 7', async () => {
  const setSleepHours = jest.fn();
  function Picker() {
    const { semanticColors } = useTheme();
    return <MoodEnergyPicker mood={undefined} setMood={jest.fn()} energy={undefined} setEnergy={jest.fn()}
      sleepHours={undefined} setSleepHours={setSleepHours} notes="" setNotes={jest.fn()}
      sc={semanticColors} styles={makeStyles(semanticColors)} />;
  }
  const view = await render(<Picker />);
  expect(view.getAllByRole('radio').map((r) => r.props.accessibilityState)).toEqual(Array(10).fill({ checked: false }));
  const hours = view.getByLabelText('No hours yet');
  expect(hours.props.children).toBe('\u2014');
  expect(StyleSheet.flatten(hours.props.style).color).toBe(lightTokens.textMuted);
  for (const icon of ['icon-remove', 'icon-add']) await fireEvent.press(view.getByTestId(icon));
  const [minus, plus] = setSleepHours.mock.calls.map(([step]) => step);
  expect([minus(undefined), plus(undefined), minus(0), plus(14)]).toEqual([7, 7, 0, 14]);
});
