/** RECIPES-M point 1 and RECIPE-LIST-M: one row for Recipes and the Prep guide, with the four numbers of a serving, in each of its states. */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { lightTokens } from '../../../theme/tokens';
import type { LibraryRecipe } from '../../../lib/recipeLibrary';
import RecipeRow, { PerServing } from '../RecipeRow';

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: require('../../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => 'legacy' }) }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name }: { name: string }) => require('react').createElement('Icon', { name }) }));

const skillet: LibraryRecipe & { description: string } = {
  id: 'r1', library_key: 'tgp/turkey-sweet-potato-skillet', created_by_id: null, title: 'Turkey Sweet Potato Skillet', description: 'One pan.', tags: ['dinner', 'high-protein'], ingredients: ['1 lb ground turkey'],
  prep_time_min: 15, cook_time_min: 30, servings: 4, calories: 1511.4, protein: 35.6, carbs: 43.4, fat: 22.4, allergens: ['dairy'], allergens_declared: true,
};
const text = (fontScale: number) => { const window = { width: 390, height: 844, scale: 2, fontScale }; Dimensions.set({ window, screen: window }); };
const press = jest.fn();
const show = async (more: Partial<LibraryRecipe> = {}, servings?: boolean) => { await render(<RecipeRow recipe={{ ...skillet, ...more }} servings={servings} onPress={press} />); };
/** Words with a dot between as the row writes them, the dot before each (RecipeRow.phone.test.tsx: none is seen at an edge): a number and its word never part. */
const dotted = (...all: string[]) => all.flatMap((words) => ['\u00b7', words.replace(/ /g, '\u00a0')]);
const THREE = dotted('36 g protein', '43 g carbs', '22 g fat'), SAID = '36 g protein, 43 g carbs, 22 g fat';
type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };
const words = () => {
  const own = (node: Node | string): string => (typeof node === 'string' ? node : (node.children ?? []).map(own).join(''));
  const walk = (node: Node | string): string[] => (typeof node === 'string' ? [] : node.type === 'Text' ? [own(node)] : (node.children ?? []).flatMap(walk));
  return walk(screen.toJSON() as unknown as Node);
};
beforeEach(() => { press.mockClear(); text(1); });

it('1: tile, title, the time, the kcal at the right, the protein, carbs and fat, the allergen line, and nothing else', async () => {
  await show();
  expect(words()).toEqual(['Turkey Sweet Potato Skillet', ...dotted('45 min'), '1,511', 'kcal', ...THREE, 'Contains dairy.']);
  const tile = StyleSheet.flatten(screen.getByTestId('stylec-thumb', { includeHiddenElements: true }).props.style);
  expect(tile).toMatchObject({ width: 64, height: 64 });
  expect(StyleSheet.flatten(screen.getByText('Turkey Sweet Potato Skillet').props.style)).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 21, color: lightTokens.textPrimary });
});

it('1: one button that says everything on it, and hands over the id alone', async () => {
  await show();
  const buttons = screen.getAllByRole('button');
  expect(buttons).toHaveLength(1);
  expect(buttons[0].props.accessibilityLabel).toBe(`Turkey Sweet Potato Skillet, 45 min, 1,511 kcal, ${SAID}, Contains dairy.`);
  await fireEvent.press(buttons[0]);
  expect(press.mock.calls).toEqual([['r1']]);
});

it('1: with large text the tile is smaller and the kcal stands before the other numbers, two on a line', async () => {
  text(1.3);
  await show();
  expect(words()).toEqual(['Turkey Sweet Potato Skillet', ...dotted('45 min', '1,511 kcal', '36 g protein', '43 g carbs', '22 g fat'), 'Contains dairy.']);
  expect(StyleSheet.flatten(screen.getByTestId('stylec-thumb', { includeHiddenElements: true }).props.style)).toMatchObject({ width: 52, height: 52 });
});

const KCAL = ['1,511', 'kcal'];
it.each<[string, Partial<LibraryRecipe>, boolean, string[], string]>([
  ['the servings on the Prep guide', {}, true, [...dotted('45 min', '4 servings'), ...KCAL, ...THREE], `45 min, 4 servings, 1,511 kcal, ${SAID}`],
  ['one serving', { servings: 1 }, true, [...dotted('45 min', '1 serving'), ...KCAL, ...THREE], `45 min, 1 serving, 1,511 kcal, ${SAID}`],
  ['overnight', { tags: ['breakfast', 'overnight'] }, false, [...dotted('Overnight'), ...KCAL, ...THREE], `Overnight, 1,511 kcal, ${SAID}`],
  ['no time', { cook_time_min: null }, false, [...KCAL, ...THREE], `1,511 kcal, ${SAID}`],
  ['no protein', { protein: null }, false, [...dotted('45 min'), ...KCAL, ...dotted('43 g carbs', '22 g fat')], '45 min, 1,511 kcal, 43 g carbs, 22 g fat'],
  ['no carbs and no fat', { carbs: null, fat: undefined }, false, [...dotted('45 min'), ...KCAL, ...dotted('36 g protein')], '45 min, 1,511 kcal, 36 g protein'],
  ['no kcal', { calories: null }, false, [...dotted('45 min'), ...THREE], `45 min, ${SAID}`],
  ['stored zeros', { calories: 0, protein: 0, carbs: 0, fat: 0 }, false, [...dotted('45 min'), '0', 'kcal', ...dotted('0 g protein', '0 g carbs', '0 g fat')], '45 min, 0 kcal, 0 g protein, 0 g carbs, 0 g fat'],
])('1: %s', async (_, more, servings, between, said) => {
  await show(more, servings);
  expect(words()).toEqual(['Turkey Sweet Potato Skillet', ...between, 'Contains dairy.']);
  expect(screen.getByRole('button').props.accessibilityLabel).toBe(`Turkey Sweet Potato Skillet, ${said}, Contains dairy.`);
});

it('the words over the numbers', async () => {
  await render(<PerServing />);
  expect(words()).toEqual(['Per serving']);
});

it('1: without a number, a tag or a declaration only the title and the allergen line stand', async () => {
  await show({ tags: null, prep_time_min: null, cook_time_min: null, calories: undefined, protein: undefined, carbs: undefined, fat: undefined, allergens: null, allergens_declared: null });
  expect(words()).toEqual(['Turkey Sweet Potato Skillet', 'Allergens not declared']);
  expect(screen.getByRole('button').props.accessibilityLabel).toBe('Turkey Sweet Potato Skillet, Allergens not declared');
});

it('1: the sign on the tile, or the photo a coach gave it', async () => {
  const icon = () => (screen.getByTestId('stylec-thumb', { includeHiddenElements: true }) as unknown as Node).children as Node[];
  await show({ tags: ['breakfast'] });
  expect(icon()[0].props.name).toBe('cafe-outline');
  await screen.rerender(<RecipeRow recipe={{ ...skillet, image_url: 'https://example.test/a.jpg' }} onPress={press} />);
  expect(icon()[0]).toMatchObject({ type: 'Image', props: { source: { uri: 'https://example.test/a.jpg' } } });
});
