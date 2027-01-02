// BOWL-PAGES: the restaurant builder's pages as a person uses them, with the three chains' own menus.
import React from 'react';
import { BackHandler, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { readMenu } from '../../../../lib/builtMeal/readMenu';
import { totalOf } from '../../../../lib/builtMeal/rules';
import type { BuiltMeal, Menu } from '../../../../lib/builtMeal/types';
import { HapticService } from '../../../../ui/haptics/haptics.service';
import BuiltMealPages, { type BuiltMealPagesProps } from '../BuiltMealPages';

jest.mock('@react-navigation/native', () => ({ useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]) }));
let mockWindow = { width: 412, height: 915, scale: 2, fontScale: 1 };
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({ __esModule: true, default: () => mockWindow }));

const menuOf = (key: string): Menu => readMenu({ ...jest.requireActual(`../../../../lib/builtMeal/__tests__/fixtures/${key}.json`), version: 'v1' }) as Menu;
const [chipotle, subway, chickfila] = ['chipotle', 'subway', 'chick-fil-a'].map(menuOf);
const day: BuiltMealPagesProps['day'] = { today: true, target: { kcal: 2000, protein_g: 140 }, eaten: { kcal: 380, protein_g: 22 }, meals: [{ label: 'Breakfast', kcal: 380 }] };
const onLog = jest.fn();
const onClose = jest.fn();
const open = (menu: Menu, more: Partial<BuiltMealPagesProps> = {}) => render(<BuiltMealPages menu={menu} day={day} mealLabel="Lunch" saving={false} onLog={onLog} onClose={onClose} {...more} />);
let taps = 0;
const press = async (...ids: (string | RegExp)[]) => { for (const id of ids) { taps += 1; await act(async () => { fireEvent.press(typeof id === 'string' ? screen.getByTestId(id) : screen.getByLabelText(id)); }); } };
/** All the words in sight, a number and its unit as they are read. */
const words = (id = 'built-meal') => { const read = (n: unknown): string => (typeof n === 'string' ? n : Array.isArray(n) ? n.map(read).join('|') : n ? read((n as { children: unknown }).children) : ''); return read(screen.getByTestId(id)).replace(/\|+/g, '|'); };
const meal = (start: string, ...parts: string[]): BuiltMeal => ({ start, picks: parts.map((p) => { const [part, amount = 'normal'] = p.split(':'); return { part, amount: amount as 'normal' }; }) });
let hardwareBack: () => unknown = () => false;

beforeEach(() => {
  jest.clearAllMocks();
  taps = 0;
  mockWindow = { width: 412, height: 915, scale: 2, fontScale: 1 };
  jest.spyOn(BackHandler, 'addEventListener').mockImplementation((_, run) => { hardwareBack = run; return { remove: jest.fn() }; });
});

it("builds the owner's bowl in eight taps, with the total and what is left in sight on every page", async () => {
  await open(chipotle);
  expect(words()).toContain('0| kcal|so far|1,620| kcal|left today');
  await press(/^Supergreens, /);
  expect(screen.getByLabelText('Chicken, 4 oz, 180 kcal')).toBeTruthy();
  await press(/^Chicken, /, /^Steak, /);
  expect(words('built-shared')).toContain('Half, 2 oz');
  expect(words()).toContain('1,450 kcal left today');
  await press('built-next');
  expect(words()).toContain('No beans or rice');
  await press('built-next', /^All nine toppings/, 'built-next');
  expect(words('built-day')).toContain('710 kcal left today|72 g protein left');
  for (const line of ['Supergreens', 'Half chicken, half steak', 'No beans or rice', 'All nine toppings']) expect(screen.getByText(line)).toBeTruthy();
  await press(/^Log to lunch$/);
  expect(taps).toBe(8);
  const [built] = onLog.mock.calls[0];
  expect(totalOf(chipotle, built)).toMatchObject({ kcal: 910, protein_g: 46, carbs_g: 50, fat_g: 56 });
  expect(onLog.mock.calls[0][1]).toBeUndefined();
});

it('LAST-MENDS-3: the protein left is what the day says after the bowl is logged', async () => {
  // Half a gram in the day: every page rounds the sum, not what is left of it.
  await open(chipotle, { meal: meal('supergreens', 'chicken:half', 'steak:half'), day: { ...day!, eaten: { kcal: 380, protein_g: 22.5 } } });
  const { protein_g } = totalOf(chipotle, meal('supergreens', 'chicken:half', 'steak:half'));
  expect(words('built-day')).toContain(`${140 - Math.round(22.5 + protein_g)} g protein left`);
});

it('says how far above the target a meal is, and nothing about the day when it is not known', async () => {
  const big = meal('burrito', 'chicken:double', 'white-rice', 'black-beans', 'cheese', 'queso-blanco', 'guacamole');
  const { rerender } = await open(chipotle, { meal: big, day: { ...day!, eaten: { kcal: 600, protein_g: 150 }, meals: [{ label: 'Breakfast', kcal: 600 }] } });
  expect(words('built-day')).toMatch(/^80 kcal above target\|Protein reached/);
  await rerender(<BuiltMealPages menu={chipotle} meal={big} day={null} mealLabel="Lunch" saving={false} onLog={onLog} onClose={onClose} />);
  expect(screen.queryByTestId('built-day')).toBeNull();
  await press('built-line-toppings');
  expect(words()).not.toContain('left');
});

it('a bread is one tap and cannot be left out; Subway then goes on step by step', async () => {
  await open(subway);
  await press('built-start-footlong');
  expect(screen.queryByTestId('built-next')).toBeNull();
  await press('built-part-multigrain', 'built-part-grilled-chicken', 'built-next', 'built-part-provolone', 'built-next');
  expect(words('built-each')).toBe('400| kcal|Multigrain|160| kcal|Protein|180| kcal|Provolone');
  await press('built-next', 'built-part-sweet-onion-teriyaki', 'built-next');
  expect(screen.getByText('Footlong, multigrain')).toBeTruthy();
  expect(screen.getByText('No vegetables')).toBeTruthy();
});

it('asks how much in a sheet; the total changes under it and stays in sight', async () => {
  await open(chipotle, { meal: meal('bowl', 'chicken', 'cheese') });
  await press('built-line-toppings', 'built-amount-cheese');
  expect(screen.getByLabelText('Half, 0.5 oz, 55 kcal')).toBeTruthy();
  await press('built-pick-double');
  expect(words('built-so-far')).toContain('400| kcal');
  expect(screen.getByTestId('built-pick-double').props.accessibilityState).toMatchObject({ checked: true });
  await press('built-done');
  expect(screen.queryByTestId('built-sheet')).toBeNull();
  expect(screen.getByLabelText('Cheese, double, 2 oz, 220 kcal')).toBeTruthy();
  await press('built-amount-cheese', 'built-take-off');
  expect(screen.getByTestId('built-part-cheese').props.accessibilityState).toMatchObject({ checked: false });
  // Guacamole is sold in one amount: there is nothing to choose.
  await press('built-part-guacamole');
  expect(screen.queryByTestId('built-amount-guacamole')).toBeNull();
});

it('two proteins at most, and one Normal or Double for the whole portion', async () => {
  await open(chipotle);
  await press('built-start-bowl', 'built-part-chicken', 'built-part-steak');
  expect(screen.getByTestId('built-part-barbacoa').props.accessibilityState).toMatchObject({ disabled: true });
  expect(words('built-shared')).toContain('Half a portion each. Two at most.');
  expect(screen.queryByTestId('built-all-half')).toBeNull();
  await press('built-all-double');
  expect(words('built-so-far')).toContain('330| kcal');
  expect(words('built-shared')).toContain('A whole portion each.');
});

it('tacos: one or three, asked on the first page', async () => {
  await open(chipotle);
  await press('built-start-soft-tacos');
  expect(words()).toContain('3 tacos');
  expect(screen.getByTestId('built-count-add').props.accessibilityState).toMatchObject({ disabled: true });
  await press('built-count-remove');
  expect(words()).toContain('1 taco|');
  expect(screen.getByTestId('built-count-remove').props.accessibilityState).toMatchObject({ disabled: true });
  await press('built-next', 'built-part-chicken', 'built-next', 'built-part-white-rice');
  expect(words()).toContain('Tap each one. Room for four more.');
});

it("the system's Back closes the sheet, then goes back a page, and leaves only from the first one", async () => {
  await open(chipotle);
  await press('built-start-bowl', 'built-next', 'built-part-white-rice', 'built-amount-white-rice');
  const back = () => act(async () => { hardwareBack(); });
  await back();
  expect(screen.queryByTestId('built-sheet')).toBeNull();
  expect(screen.getByTestId('built-part-white-rice').props.accessibilityState).toMatchObject({ checked: true });
  await back();
  expect(screen.getByTestId('built-part-chicken')).toBeTruthy();
  await back();
  expect(onClose).not.toHaveBeenCalled();
  await back();
  expect(onClose).toHaveBeenCalledTimes(1);
});

it('a change opens on the whole meal, a line opens its step, the button leads straight back, and what is new is marked', async () => {
  const onMoveOrDelete = jest.fn();
  await open(chipotle, { meal: meal('supergreens', 'chicken', 'cheese'), changing: true, usual: { kcal: 920, meal: meal('burrito', 'chicken') }, onMoveOrDelete });
  expect(screen.queryByText('Changed')).toBeNull();
  await press('built-line-protein', 'built-part-steak');
  expect(words()).toContain('See your bowl');
  await press('built-next');
  expect(screen.getAllByText('Changed')).toHaveLength(1);
  expect(screen.getByLabelText('Make this your usual. 640 kcal less than your usual of 920.')).toBeTruthy();
  await press('built-usual', 'built-log');
  expect(screen.getByLabelText('Save changes')).toBeTruthy();
  expect(onLog).toHaveBeenCalledWith(expect.objectContaining({ start: 'supergreens' }), true);
  await press('built-move-delete');
  expect(onMoveOrDelete).toHaveBeenCalledTimes(1);
});

it('the bowl that is the usual says so, with no switch; a change to it offers the switch again', async () => {
  const usual = { kcal: 640, meal: meal('supergreens', 'cheese', 'chicken') };
  await open(chipotle, { meal: meal('supergreens', 'chicken', 'cheese'), changing: true, usual });
  expect(screen.getByText('Your usual at Chipotle')).toBeTruthy();
  expect(screen.queryByTestId('built-usual')).toBeNull();
  expect(words()).not.toMatch(/Make this your usual|same calories/);
  await press('built-line-protein', 'built-part-steak', 'built-next');
  expect(screen.queryByText('Your usual at Chipotle')).toBeNull();
  expect(screen.getByTestId('built-usual').props.accessibilityState).toMatchObject({ checked: false });
});

describe('the switch of the usual, on a server that takes "off" too', () => {
  const bowl = meal('supergreens', 'chicken', 'cheese');
  const usual = { kcal: 640, meal: bowl };
  const isOn = () => screen.getByTestId('built-usual').props.accessibilityState.checked;
  const said = () => screen.getByTestId('built-usual').props.accessibilityLabel;
  const logged = async () => { await press('built-log'); return onLog.mock.calls[onLog.mock.calls.length - 1][1]; };

  it('the meal is the usual: on, and it can be turned off', async () => {
    await open(chipotle, { meal: bowl, changing: true, usual, choice: { first: false } });
    expect([said(), isOn()]).toEqual(['Your usual at Chipotle', true]);
    expect(await logged()).toBe(true);
    await press('built-usual');
    expect([said(), isOn(), await logged()]).toEqual(['Your usual at Chipotle', false, false]);
  });

  it('another meal: off with the calories beside it; a tap for one meal is not a tap for the other', async () => {
    await open(chipotle, { meal: bowl, changing: true, usual, choice: { first: false } });
    await press('built-line-protein', 'built-part-steak', 'built-next');
    expect([said(), isOn()]).toEqual([expect.stringMatching(/^Make this your usual\. .* than your usual of 640\.$/), false]);
    expect(await logged()).toBe(false);
    await press('built-usual');
    expect(await logged()).toBe(true);
    await press('built-usual', 'built-line-protein', 'built-part-steak', 'built-next');
    // The usual again, as it was opened: turning the other meal off took nothing from it.
    expect([said(), isOn(), await logged()]).toEqual(['Your usual at Chipotle', true, true]);
  });

  it('the first meal at a place: on, without a line to compare; where there is no usual by choice: off', async () => {
    await open(chipotle, { meal: bowl, usual: null, choice: { first: true } });
    expect([said(), isOn(), await logged()]).toEqual(['Make this your usual', true, true]);
    await press('built-usual');
    expect([isOn(), await logged()]).toEqual([false, false]);
    await screen.unmount();
    await open(chipotle, { meal: bowl, changing: true, usual: null, choice: { first: false } });
    expect([said(), isOn(), await logged()]).toEqual(['Make this your usual', false, false]);
  });

  it('the server of today: the first meal has no switch, and nothing is said of the usual', async () => {
    await open(chipotle, { meal: bowl, usual: null });
    expect(screen.queryByTestId('built-usual')).toBeNull();
    expect(words()).not.toMatch(/your usual/i);
    expect(await logged()).toBeUndefined();
  });
});

it('another start asks for what it needs before the meal can be logged', async () => {
  await open(subway, { meal: meal('wrap', 'turkey') });
  await press('built-line-length', 'built-start-footlong');
  expect(screen.getByTestId('built-part-italian')).toBeTruthy();
  await act(async () => { hardwareBack(); });
  await act(async () => { hardwareBack(); });
  expect(screen.queryByTestId('built-log')).toBeNull();
  await press(/^Pick your bread$/, 'built-part-italian');
  expect(screen.getByText('Footlong, Italian')).toBeTruthy();
  expect(screen.getByTestId('built-log')).toBeTruthy();
});

it('with nothing in it the page says so and leads to the first step', async () => {
  await open(chipotle, { meal: { start: '', picks: [] } });
  expect(screen.getAllByText('Nothing yet')).toHaveLength(4);
  expect(words()).toContain('Nothing is in it yet.\nStart with the base.');
  expect(screen.queryByTestId('built-log')).toBeNull();
  await press(/^Pick your base$/);
  expect(screen.getByTestId('built-start-supergreens')).toBeTruthy();
});

it('while it saves the button waits, and a save that failed is said over it', async () => {
  await open(chipotle, { meal: meal('bowl', 'chicken'), saving: true, problem: 'This food was not added.' });
  expect(screen.getByTestId('built-log').props.accessibilityState).toMatchObject({ busy: true, disabled: true });
  expect(screen.getByRole('alert').props.children).toBe('This food was not added.');
});

it('a swap at Chick-fil-A shows and says its difference', async () => {
  await open(chickfila);
  await press('built-start-deluxe');
  expect(words()).toContain('Comes with: Buttery white bun.');
  expect(words()).toContain('+30 kcal');
  expect(words()).toContain('\u2212180 kcal');
  await press(/^No bun, 180 kcal less$/);
  expect(words('built-so-far')).toContain('310| kcal');
});

it('a part without a number is named and not counted', async () => {
  const parts = { ...chipotle.parts, mole: { name: 'House mole', kind: 'sauce' as const } };
  const toppings = chipotle.forms.bowl.steps[2];
  const menu: Menu = { ...chipotle, parts, forms: { ...chipotle.forms, bowl: { steps: [...chipotle.forms.bowl.steps.slice(0, 2), { ...toppings, groups: [{ ...toppings.groups[0], parts: [...toppings.groups[0].parts, { part: 'mole' }] }] }] } } };
  await open(menu, { meal: meal('bowl', 'chicken', 'mole') });
  expect(screen.getByText('Chipotle gives no number for house mole. It is not in the total.')).toBeTruthy();
  expect(words()).toContain('180| kcal');
  expect(words('built-line-toppings')).not.toContain('0');
  await press('built-line-toppings');
  expect(screen.getByLabelText('House mole, no number')).toBeTruthy();
});

it('at 200 percent the picture leaves the head, a step is said in words and no name is cut', async () => {
  mockWindow = { width: 360, height: 780, scale: 2, fontScale: 2 };
  await open(chipotle);
  await press('built-start-bowl');
  expect(screen.getByText('Step 2 of 4')).toBeTruthy();
  expect(screen.queryByTestId('meal-drawing', { includeHiddenElements: true })).toBeNull();
  for (const name of screen.getAllByText(/./)) expect([undefined, 2]).toContain(name.props.numberOfLines);
});

it('a part that goes in gives one small vibration, and every target is at least 44 pt with its reach', async () => {
  const soft = jest.spyOn(HapticService, 'softImpact').mockResolvedValue(undefined as never);
  await open(chipotle);
  await press('built-start-bowl');
  soft.mockClear();
  await press('built-part-chicken');
  expect(soft).toHaveBeenCalledTimes(1);
  expect(StyleSheet.flatten(screen.getByTestId('built-back').props.style)).toMatchObject({ width: 44, height: 44 });
});
