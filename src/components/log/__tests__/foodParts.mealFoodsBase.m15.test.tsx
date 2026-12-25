jest.mock('../FoodSearchView', () => jest.requireActual('../FoodSearchView_m15'));
/**
 * MEAL-FOODS-BASE-M, point 8: three parts of the client's food pages take optional props, for a page that is not a day. Without
 * them they say and hold what they did; the credit line of Open Food Facts stands with and without them.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import FoodSearchView from '../FoodSearchView';
import QuantityPickerModal from '../QuantityPickerModal';
import ManualFoodEntryForm from '../ManualFoodEntryForm';
import type { SearchResult } from '../../../utils/log/types';

jest.mock('../../FoodImage', () => ({ __esModule: true, default: () => null }));

const nothing = () => undefined;
const bar: SearchResult = { id: 'off_0123', name: 'Protein bar', calories: 360, protein: 30, carbs: 40, fat: 9, nutrient_basis: 'PER_100G', serving_size_grams: 60, supports_volume_units: false, from_open_food_facts: true };
const CREDIT = /Open Food Facts/;
type Search = React.ComponentProps<typeof FoodSearchView>;
const base: Search = {
  searchQuery: '', onSearchChange: nothing, onClearSearch: nothing, onRetrySearch: nothing, searching: false, showSlowMessage: false, searchError: null, searchResults: [], didYouMean: [],
  recentTab: 'recent', onRecentTabChange: nothing, recentFoods: [], frequentFoods: [], onSelectFood: nothing,
};
type HostNode = { type: string; props: Record<string, unknown>; children: Array<HostNode | string> | null };
/** Every text on the page, in order. */
function words(): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object') {
      const { type, children } = node as HostNode;
      if (type === 'Text') found.push((children ?? []).map((c) => (typeof c === 'string' ? c : '')).join(''));
      (children ?? []).forEach(walk);
    }
  };
  walk(screen.toJSON());
  return found.filter((text) => /[a-z0-9]/i.test(text)); // an icon is a letter of its own font
}

describe('8: the search view', () => {
  const failed = 'Search unavailable. Check your connection.';
  const STATES: [string, Partial<Search>, string[], string[]][] = [
    ['nothing logged', {}, ['Quick add', 'Recent', 'Frequent', 'No foods logged in the last 7 days', 'Search for a food above or enter its label details manually.'],
      ['Recent', 'Frequent', 'No foods yet', 'Foods you use in meals will stand here.']],
    ['nothing on Frequent', { recentTab: 'frequent' }, ['Quick add', 'Recent', 'Frequent', 'No frequent foods yet', 'Search for a food above or enter its label details manually.'],
      ['Recent', 'Frequent', 'No foods yet', 'Foods you use in meals will stand here.']],
    ['the foods did not load', { browseUnavailable: true }, ['Quick add', 'Recent', 'Frequent', 'Recent foods could not load', 'Check the connection, or tap Quick add to save this food now.'],
      ['Recent', 'Frequent', 'Recent foods could not load', 'Check your connection.']],
    ['the foods are being read', { browseLoading: true }, ['Quick add', 'Recent', 'Frequent'], ['Recent', 'Frequent']],
    ['a food of Open Food Facts on Recent', { recentFoods: [bar] }, ['Quick add', 'Recent', 'Frequent', 'Protein bar', '100 g, 30 g protein', '360', 'CREDIT'],
      ['Recent', 'Frequent', 'Protein bar', '100 g, 30 g protein', '360', 'CREDIT']],
    ['results', { searchQuery: 'bar', searchResults: [bar] }, ['Protein bar', '100 g, 30 g protein', '360', 'Not found? Quick add it', 'CREDIT'], ['Protein bar', '100 g, 30 g protein', '360', 'CREDIT']],
    ['something near', { searchQuery: 'baar', didYouMean: [bar] }, ['Did you mean', 'Protein bar', '100 g, 30 g protein', '360', 'Not found? Quick add it', 'CREDIT'],
      ['Did you mean', 'Protein bar', '100 g, 30 g protein', '360', 'CREDIT']],
    ['a search on its way', { searchQuery: 'bar', searching: true }, ['Enter manually'], []],
    ['no result', { searchQuery: 'zzzz' }, ['No results found', 'Not found? Quick add it'], ['No results found']],
    ['a failed search', { searchQuery: 'bar', searchError: failed }, [failed, 'Search unavailable', 'Check the connection and retry, or enter food details manually below.', 'Try again', 'Enter manually'],
      [failed, 'Search unavailable', 'Try again']],
  ];
  const read = () => words().map((w) => (CREDIT.test(w) ? 'CREDIT' : w));

  it.each(STATES)('%s: as before without the props; with other empty words and no Quick add only what is true there', async (_, state, before, other) => {
    const page = await render(<FoodSearchView {...base} {...state} onEnterManualMode={nothing} />);
    expect(read()).toEqual(before);
    expect(!!screen.queryByTestId('food-tools')).toBe(before.includes('Quick add'));
    await page.rerender(<FoodSearchView {...base} {...state} emptyWords={{ title: 'No foods yet', line: 'Foods you use in meals will stand here.' }} />);
    expect(read()).toEqual(other);
    expect([screen.queryByTestId('food-tools'), screen.queryByLabelText(/^Quick add/), screen.queryAllByText(/manual|Quick add/i)]).toEqual([null, null, []]);
  });

  it('the search box has room over it wherever no Quick add stands there: while searching, and on a page without it', async () => {
    const room = () => StyleSheet.flatten(screen.getByTestId('food-search-line').props.style).marginTop;
    const page = await render(<FoodSearchView {...base} onEnterManualMode={nothing} />);
    const seen = [room()];
    for (const over of [{ onEnterManualMode: nothing, searchQuery: 'bar' }, {}, { searchQuery: 'bar' }]) { await page.rerender(<FoodSearchView {...base} {...over} />); seen.push(room()); }
    expect(seen).toEqual([undefined, 12, 12, 12]);
  });

  it('other empty words alone leave Quick add where it stands', async () => {
    await render(<FoodSearchView {...base} onEnterManualMode={nothing} emptyWords={{ title: 'No foods yet', line: 'Search above.' }} />);
    expect(read()).toEqual(['Quick add', 'Recent', 'Frequent', 'No foods yet', 'Search above.']);
  });
});

describe('8: the portion page', () => {
  const portion = { visible: true, selectedFood: bar, quantityInput: '1', selectedUnit: 'serving', onQuantityChange: nothing, onUnitChange: nothing, onConfirm: jest.fn(), onCancel: nothing };
  const buttons = () => words().filter((w) => ['Log food', 'Save amount', 'Remove', 'Cancel', 'Add another food'].includes(w));

  it('without the props: Log food and Cancel; with them its own word, and the further rows between the button and Cancel', async () => {
    const page = await render(<QuantityPickerModal {...portion} />);
    expect(buttons()).toEqual(['Log food', 'Cancel']);
    await page.rerender(<QuantityPickerModal {...portion} confirmLabel="Save amount" under={<Text>Remove</Text>} />);
    expect(buttons()).toEqual(['Save amount', 'Remove', 'Cancel']);
    await fireEvent.press(screen.getByRole('button', { name: 'Save amount' }));
    expect(portion.onConfirm).toHaveBeenCalledTimes(1);
    await page.rerender(<QuantityPickerModal {...portion} onAddAnother={nothing} under={<Text>Remove</Text>} />);
    expect(buttons()).toEqual(['Log food', 'Remove', 'Add another food']);
  });
});

describe('8: the manual form', () => {
  it.each([[undefined, 'Log food'], ['Add to meal', 'Add to meal']])('the word on its button: %p is "%s"', async (confirmLabel, label) => {
    const onSubmit = jest.fn();
    await render(<ManualFoodEntryForm fields={{ foodName: 'Lunch', calories: '1', protein: '0', carbs: '0', fat: '0', quantity: '1', unit: 'serving' }} onFieldChange={nothing} onBack={nothing}
      onSubmit={onSubmit} confirmLabel={confirmLabel} />);
    await fireEvent.press(screen.getByRole('button', { name: label }));
    expect([screen.getByTestId('manual-log-food').props.accessibilityLabel, onSubmit.mock.calls.length]).toEqual([label, 1]);
  });
});
