/** QUICK-ADD: where the server takes it, the form asks for name, calories and protein; "Add carbs and fat" opens the rest. */
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react-native';
import ManualFoodEntryForm from '../ManualFoodEntryForm';
import { QuantityPickerContent } from '../QuantityPickerModal';
import DayTotalsLine from '../day/DayTotalsLine';

const fields = { foodName: 'Shake', calories: '180', protein: '30', carbs: '', fat: '', quantity: '1', unit: 'serving' };
const props = { fields, onFieldChange: jest.fn(), onBack: jest.fn(), onSubmit: jest.fn() };
beforeEach(() => jest.clearAllMocks());

it('asks for three things, and they are enough to log', async () => {
  await render(<ManualFoodEntryForm {...props} carbsFatOptional />);
  expect(screen.getByText('Enter manually')).toBeTruthy(); // the word of the link that opens it
  expect(screen.getByText('For the whole portion you ate.')).toBeTruthy();
  for (const label of ['Food name', 'Calories', 'Protein (g)']) expect(screen.getByText(label)).toBeTruthy();
  for (const label of ['Carbs (g)', 'Fat (g)', 'Portion quantity', 'Unit']) expect(screen.queryByText(label)).toBeNull();
  await fireEvent.press(screen.getByText('Log food'));
  expect(props.onSubmit).toHaveBeenCalledTimes(1);
});

it('"Add carbs and fat" opens the rest; left empty they say "Not known" and the food can still be logged', async () => {
  await render(<ManualFoodEntryForm {...props} carbsFatOptional />);
  await fireEvent.press(screen.getByText('Add carbs and fat'));
  for (const label of ['Carbs (g)', 'Fat (g)', 'Portion quantity', 'Unit']) expect(screen.getByText(label)).toBeTruthy();
  expect(screen.queryByText('Add carbs and fat')).toBeNull();
  expect(screen.getAllByPlaceholderText('Not known')).toHaveLength(2);
  await fireEvent.press(screen.getByText('Log food'));
  expect(props.onSubmit).toHaveBeenCalledTimes(1);
});

it('without calories or protein it says so and logs nothing', async () => {
  await render(<ManualFoodEntryForm {...props} carbsFatOptional fields={{ ...fields, protein: '' }} />);
  expect(screen.getByText('Enter calories and protein. Use 0 if there is none.')).toBeTruthy();
  await fireEvent.press(screen.getByText('Log food'));
  expect(props.onSubmit).not.toHaveBeenCalled();
});

it('what was typed before is never hidden', async () => {
  await render(<ManualFoodEntryForm {...props} carbsFatOptional fields={{ ...fields, carbs: '12' }} />);
  expect(screen.getByDisplayValue('12')).toBeTruthy();
});

it("the day's line says which sums are not whole", async () => {
  const s = new Proxy({}, { get: () => ({ marginLeft: 0 }) }) as never;
  const totals = { carbs: 50, fat: 5, targets: null, mode: 'full' as const };
  const view = await render(<DayTotalsLine s={s} totals={{ ...totals, notKnown: { carbs: 1, fat: 1, foods: 1 } }} />);
  expect(screen.getByText(/Carbs and fat of 1 food are not known\.$/)).toBeTruthy();
  await view.rerender(<DayTotalsLine s={s} totals={{ ...totals, notKnown: null }} />);
  expect(screen.queryByText(/not known/)).toBeNull();
});

it('another unit of a food whose carbs are not known is the same food, and still says so', async () => {
  const soup = { id: 'soup', name: 'Soup', calories: 50, protein: 5, carbs: NaN, fat: 2, nutrient_basis: 'PER_100G', serving_size: '1 bowl', serving_size_grams: 240, supports_volume_units: false } as const;
  const unit = jest.fn();
  const sheet = (selectedUnit: string, quantityInput: string) => (
    <QuantityPickerContent selectedFood={soup} quantityInput={quantityInput} selectedUnit={selectedUnit} onQuantityChange={jest.fn()} onUnitChange={unit} onConfirm={jest.fn()} onCancel={jest.fn()} />
  );
  const view = await render(sheet('g', '120'));
  await fireEvent.press(screen.getByLabelText('Portion unit serving'));
  expect(unit).toHaveBeenCalledWith('serving', '0.5');
  await view.rerender(sheet('serving', '0.5'));
  expect(screen.getByTestId('portion-summary')).toHaveTextContent('60 kcal, 6 g protein, carbs not known, 2 g fat.');
});
