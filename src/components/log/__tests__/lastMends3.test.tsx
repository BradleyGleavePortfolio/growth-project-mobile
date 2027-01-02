/** LAST-MENDS-3: a unit keeps the amount of food, search stands first in the Add sheet, and what is left is rounded once. */
import React, { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import FoodSearchView from '../FoodSearchView';
import { QuantityPickerContent } from '../QuantityPickerModal';
import { dayLeft, eatenOf } from '../../../utils/log/foodTimeline';
import type { FoodLog } from '../../../types';
import type { SearchResult } from '../../../utils/log/types';

jest.mock('../../FoodImage', () => ({ __esModule: true, default: () => null }));

const whey: SearchResult = { id: 'whey', name: 'Whey', calories: 393, protein: 79, carbs: 9, fat: 4, nutrient_basis: 'PER_100G', serving_size: '1 scoop', serving_size_grams: 30, supports_volume_units: false };
const chicken: SearchResult = { ...whey, id: 'chicken', name: 'Chicken breast', calories: 165, protein: 31, carbs: 0, fat: 3.6, serving_size: '1 breast', serving_size_grams: 172 };
const DAY = { target: { calories: 1844, protein: 133 }, eaten: { calories: 0, protein: 0 } };

function Sheet({ food, quantity, unit: first, day }: { food: SearchResult; quantity: string; unit: string; day?: typeof DAY }) {
  const [amount, setAmount] = useState(quantity);
  const [unit, setUnit] = useState(first);
  return <QuantityPickerContent selectedFood={food} quantityInput={amount} selectedUnit={unit} day={day} onQuantityChange={setAmount}
    onUnitChange={(next, same) => { setUnit(next); setAmount(same); }} onConfirm={jest.fn()} onCancel={jest.fn()} />;
}
const tab = (unit: string) => fireEvent.press(screen.getByLabelText(`Portion unit ${unit}`));
const amount = () => screen.getByLabelText('Food quantity').props.value;
const canLog = () => !screen.getByTestId('quantity-log-food').props.accessibilityState?.disabled;

describe('another unit is the same food', () => {
  it('one scoop of 30 g becomes 30 g', async () => {
    await render(<Sheet food={whey} quantity="1" unit="serving" />);
    await tab('g');
    expect(amount()).toBe('30');
  });

  it('120 g of chicken becomes its share of a breast, never 120 breasts, and is 120 g again on the way back', async () => {
    await render(<Sheet food={chicken} quantity="120" unit="g" />);
    await tab('serving');
    expect(amount()).toBe('0.7');
    expect(screen.getByTestId('portion-summary')).toHaveTextContent('199 kcal, 37 g protein, 0 g carbs, 4 g fat.');
    await tab('oz');
    expect(amount()).toBe('4.23');
    await tab('oz');
    await tab('g');
    expect(amount()).toBe('120');
  });

  it.each([['4 oz (113g)', 113, '4'], ['3 oz (85 g)', 85, '3'], ['1 oz', 28, '1']])(
    'one serving of "%s", %i g, is %s oz, and the same calories (WALK-MENDS-M)', async (words, grams, ounces) => {
      await render(<Sheet food={{ ...chicken, serving_size: words, serving_size_grams: grams }} quantity="1" unit="serving" />);
      const before = screen.getByTestId('portion-summary').props.children;
      await tab('oz');
      expect(amount()).toBe(ounces);
      expect(screen.getByTestId('portion-summary').props.children).toEqual(before);
      await tab('g');
      expect(amount()).toBe(String(grams));
    });

  it('where nobody knows what a serving weighs the field is emptied, and nothing can be logged before a number stands in it', async () => {
    // The server sends 100 where a portion has no weight (labelServing.ts).
    await render(<Sheet food={{ ...chicken, serving_size_grams: 100 }} quantity="2" unit="serving" />);
    expect(screen.getByText('1 serving = 1 breast')).toBeTruthy();
    await tab('g');
    expect(amount()).toBe('');
    expect(canLog()).toBe(false);
    await tab('serving');
    expect(amount()).toBe('2');
  });

  it.each<[string, Partial<SearchResult>]>([
    ['1 serving = 1 scoop, 30 g', {}], ['1 serving = 2 slices (16g)', { serving_size: '2 slices (16g)', serving_size_grams: 16 }],
    ['1 serving = 30 g', { serving_size: undefined }],
  ])('"%s"', async (line, more) => {
    await render(<Sheet food={{ ...whey, ...more }} quantity="1" unit="serving" />);
    expect(screen.getByText(line)).toBeTruthy();
  });
});

it('the Add sheet: search first, then "Enter manually" and the photo, and no second name for typing the numbers', async () => {
  const typeIt = jest.fn();
  const nothing = jest.fn();
  const sheet = (more = {}) => <FoodSearchView searchQuery="" onSearchChange={nothing} onClearSearch={nothing} onRetrySearch={nothing} searching={false} showSlowMessage={false}
    searchError={null} searchResults={[]} didYouMean={[]} recentTab="recent" onRecentTabChange={nothing} recentFoods={[]} frequentFoods={[]} onSelectFood={nothing}
    onEnterManualMode={typeIt} onMealPhoto={nothing} {...more} />;
  const page = await render(sheet());
  const drawn = screen.root!.queryAll((node) => !!node.props.testID || node.props.accessibilityRole === 'button')
    .map((node) => node.props.testID ?? node.props.accessibilityLabel);
  const ways = ['food-search-line', 'Enter manually', 'Photo of a meal', 'food-search-tabs'];
  expect(drawn.filter((what) => ways.includes(what))).toEqual(ways);
  await fireEvent.press(screen.getByRole('button', { name: 'Enter manually' }));
  expect(typeIt).toHaveBeenCalledWith();
  for (const more of [{}, { browseUnavailable: true }, { searchQuery: 'zzzz' }, { searchQuery: 'whey', searchResults: [whey] }, { searchQuery: 'whey', searchError: 'Search unavailable.' }]) {
    await page.rerender(sheet(more));
    expect(screen.queryByText(/Quick add/i)).toBeNull();
  }
});

describe('what is left is rounded once, after the sum', () => {
  const row = (protein: number, quantityMultiplier: number) => ({ protein: Math.round(protein * quantityMultiplier), calories: 0, quantityMultiplier,
    foodItem: { ...whey, protein, calories: 0 } }) as FoodLog;

  it('the sheet says what the page says when the food is logged', async () => {
    // Oatmeal, 5.85 g, counts as 6 on the page; 45 g of whey are 35.55 g: 41.4 g of 133 together.
    const oats = row(2.5, 2.34);
    const eaten = eatenOf([oats], { calories: 0, protein: 6 });
    await render(<Sheet food={whey} quantity="45" unit="g" day={{ ...DAY, eaten }} />);
    const after = dayLeft(DAY.target, { calories: 177, protein: Math.round(5.85 + 35.55) });
    expect(after?.protein).toBe(92);
    expect(screen.getByTestId('portion-after-plate')).toHaveTextContent(`After this plate: 1,667 kcal left and ${after?.protein} g protein to go.`);
  });

  it('a day whose foods do not add up to its total keeps the total', () => {
    expect(eatenOf([row(2.5, 2.34)], { calories: 300, protein: 40 })).toEqual({ calories: 300, protein: 40 });
  });
});
