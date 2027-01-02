/** REFINE-REST: the chips, Weekly and the consultation card look like Summary: the page's own ground, a hairline, round corners, commas in thousands. */
import React from 'react';
import { StyleSheet } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import { layout, radius } from '../../../../theme/tokens';
import { testColors } from '../../../client/wearables/recoveryTestColors';
import { DateRangeSelector, makeDrStyles } from '../DateRangeSelector';
import { cardOf } from '../styles';
import { makeWsStyles, WeeklySummaryTab } from '../WeeklySummaryTab';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../../../../theme/ThemeProvider', () => ({ useTheme: () => ({ colors: jest.requireActual('../../../client/wearables/recoveryTestColors').testColors }) }));

it('the day chips are round, tall enough for a thumb, say which one is chosen, and bring no margin of their own', async () => {
  const onSelect = jest.fn();
  const view = await render(<DateRangeSelector selectedDays={30} onSelect={onSelect} />);
  const chips = view.getAllByRole('button');
  expect(chips.map((c) => [StyleSheet.flatten(c.props.style).borderRadius, StyleSheet.flatten(c.props.style).minHeight, c.props.accessibilityState.selected]))
    .toEqual([false, true, false].map((chosen) => [radius.chip, layout.touchMin, chosen]));
  expect(makeDrStyles(testColors).row).not.toHaveProperty('paddingHorizontal');
  await fireEvent.press(view.getByText('90 days'));
  expect(onSelect).toHaveBeenCalledWith(90);
});

it('a week stands in the card of Summary, at the page\'s own margin, with commas in every thousand', async () => {
  const week = {
    weekStart: '2026-12-28', weekEnd: '2027-01-03', weekLabel: 'Dec 28 – Jan 3', totalCalories: 15400, totalProtein: 1120, totalWeightMoved: 14745, latestWeight: 182.4, workoutCount: 1,
  };
  const view = await render(<WeeklySummaryTab summaries={[week]} days={30} expandedWeeks={new Set()} onToggleWeek={jest.fn()} />);
  for (const words of ['15,400', '1,120g', '14,745', '1 workout', '182.4 lb']) expect(view.getByText(words)).toBeTruthy();
  const styles = makeWsStyles(testColors);
  expect(styles.card).toMatchObject(cardOf(testColors));
  expect(styles.container).not.toHaveProperty('paddingHorizontal');
});
