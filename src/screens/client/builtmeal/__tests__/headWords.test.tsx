// REFINE-2-2: what the head of the restaurant builder says of a part that stays as it comes, and of two halves, with the chains' own menus.
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { readMenu } from '../../../../lib/builtMeal/readMenu';
import { stepsOf } from '../../../../lib/builtMeal/rules';
import type { BuiltMeal, Menu } from '../../../../lib/builtMeal/types';
import BuiltMealPages from '../BuiltMealPages';
import { asItComes, leadWords } from '../words';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]) }));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => ({ width: 412, height: 915, scale: 2, fontScale: 1 }) }));

const menuOf = (key: string): Menu => readMenu({ ...jest.requireActual(`../../../../lib/builtMeal/__tests__/fixtures/${key}.json`), version: 'v1' }) as Menu;
const [chipotle, subway, chickfila] = ['chipotle', 'subway', 'chick-fil-a'].map(menuOf);
const meal = (start: string, ...parts: string[]): BuiltMeal => ({ start, picks: parts.map((part) => ({ part, amount: 'normal' })) });
const open = (menu: Menu) => render(<BuiltMealPages menu={menu} day={null} mealLabel="Lunch" saving={false} onLog={jest.fn()} onClose={jest.fn()} />);
const press = async (...ids: string[]) => { for (const id of ids) await act(async () => { fireEvent.press(screen.getByTestId(id)); }); };
const step = (key: string): string => screen.getByTestId(`built-step-${key}`).props.accessibilityLabel;

it('"Keep the bun" is done in the counter; what is left out keeps its dash, the page of now and the ones ahead stay as they are', async () => {
  await open(chickfila);
  await press('built-start-chicken-sandwich');
  expect([step('bun'), step('toppings')]).toEqual(['Step 2 of 4, Bun', 'Step 3 of 4, Add']);
  await press('built-next');
  expect([step('bun'), step('toppings'), step('sauce')]).toEqual(['Step 2 of 4, Bun, done', 'Step 3 of 4, Add', 'Step 4 of 4, Sauce']);
  await press('built-next');
  expect(step('toppings')).toBe('Step 3 of 4, Add, left out');
});

it('no beans and no rice stay left out', async () => {
  await open(chipotle);
  await press('built-start-bowl', 'built-part-chicken', 'built-next', 'built-next');
  expect([step('protein'), step('beans-and-rice')]).toEqual(['Step 2 of 4, Protein, done', 'Step 3 of 4, Beans and rice, left out']);
});

it('as it comes: nothing swapped where something comes with it, or nothing taken out; never a bun that was taken off', () => {
  const said = (menu: Menu, m: BuiltMeal) => stepsOf(menu, m).filter((s) => asItComes(menu, m, s)).map((s) => s.key);
  expect(said(chickfila, meal('deluxe'))).toEqual(['bun', 'cheese']);
  expect(said(chickfila, meal('deluxe', 'bun-none'))).toEqual(['cheese']);
  expect(said(chickfila, meal('southwest'))).toEqual(['chicken', 'dressing', 'without']);
  expect(said(chickfila, meal('southwest', 'no-pepitas'))).toEqual(['chicken', 'dressing']);
  expect(said(chipotle, meal('bowl'))).toEqual([]);
  expect(said(subway, meal('footlong'))).toEqual([]);
});

it('two halves are named together, or left away together where the line is long already', () => {
  // A step that something is picked in: what came before it stands over what to do.
  const lead = (menu: Menu, at: number, ...m: [string, ...string[]]) => leadWords(menu, meal(...m), stepsOf(menu, meal(...m))[at], 'Toppings')[0];
  expect(lead(chipotle, 1, 'bowl', 'chicken', 'steak', 'white-rice')).toBe('Burrito bowl, half chicken, half steak.');
  expect(lead(chipotle, 2, 'bowl', 'chicken', 'steak', 'white-rice', 'brown-rice', 'cheese')).toBe('Burrito bowl, half chicken, half steak.');
  expect(lead(chipotle, 2, 'bowl', 'chicken', 'white-rice', 'brown-rice', 'cheese')).toBe('Burrito bowl, chicken.');
  // As today: one after the other from the end.
  expect(lead(chipotle, 2, 'bowl', 'chicken', 'white-rice', 'black-beans', 'cheese')).toBe('Burrito bowl, chicken.');
  expect(lead(subway, 2, 'footlong', 'italian', 'grilled-chicken', 'turkey', 'provolone')).toBe('Footlong, Italian.');
});
