/** RECIPES-M point 1: one row for Recipes and the Prep guide, in each of its states. */
import React from 'react';
import { Dimensions, StyleSheet } from 'react-native';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { lightTokens } from '../../../theme/tokens';
import type { LibraryRecipe } from '../../../lib/recipeLibrary';
import RecipeRow from '../RecipeRow';

jest.mock('../../../theme/ThemeProvider', () => ({ useTheme: () => ({ semanticColors: require('../../../theme/tokens').lightTokens, colors: new Proxy({}, { get: () => 'legacy' }) }) }));
jest.mock('@expo/vector-icons', () => ({ Ionicons: ({ name }: { name: string }) => require('react').createElement('Icon', { name }) }));

const skillet: LibraryRecipe & { description: string; carbs: number; fat: number } = {
  id: 'r1', library_key: 'tgp/turkey-sweet-potato-skillet', created_by_id: null, title: 'Turkey Sweet Potato Skillet', description: 'One pan.', tags: ['dinner', 'high-protein'], ingredients: ['1 lb ground turkey'],
  prep_time_min: 15, cook_time_min: 30, servings: 4, calories: 1511.4, protein: 35.6, carbs: 43, fat: 22, allergens: ['dairy'], allergens_declared: true,
};
const text = (fontScale: number) => { const window = { width: 390, height: 844, scale: 2, fontScale }; Dimensions.set({ window, screen: window }); };
const press = jest.fn();
const show = async (more: Partial<LibraryRecipe> = {}, second?: 'protein' | 'servings') => { await render(<RecipeRow recipe={{ ...skillet, ...more }} second={second} onPress={press} />); };
type Node = { type: string; props: Record<string, unknown>; children: (Node | string)[] | null };
const words = () => {
  const own = (node: Node | string): string => (typeof node === 'string' ? node : (node.children ?? []).map(own).join(''));
  const walk = (node: Node | string): string[] => (typeof node === 'string' ? [] : node.type === 'Text' ? [own(node)] : (node.children ?? []).flatMap(walk));
  return walk(screen.toJSON() as unknown as Node);
};
beforeEach(() => { press.mockClear(); text(1); });

it('1: tile, title, time and protein, the allergen line, the kcal at the right, and nothing else', async () => {
  await show();
  expect(words()).toEqual(['Turkey Sweet Potato Skillet', '45 min \u00b7 36 g protein', 'Contains dairy.', '1,511', 'kcal']);
  const tile = StyleSheet.flatten(screen.getByTestId('stylec-thumb', { includeHiddenElements: true }).props.style);
  expect(tile).toMatchObject({ width: 64, height: 64 });
  expect(StyleSheet.flatten(screen.getByText('Turkey Sweet Potato Skillet').props.style)).toMatchObject({ fontFamily: 'CormorantGaramond_500Medium', fontSize: 21, color: lightTokens.textPrimary });
});

it('1: one button that says everything on it, and hands over the id alone', async () => {
  await show();
  const buttons = screen.getAllByRole('button');
  expect(buttons).toHaveLength(1);
  expect(buttons[0].props.accessibilityLabel).toBe('Turkey Sweet Potato Skillet, 45 min, 36 g protein, 1,511 kcal, Contains dairy.');
  await fireEvent.press(buttons[0]);
  expect(press.mock.calls).toEqual([['r1']]);
});

it('1: with large text the tile is smaller and the kcal joins the line, as on the Prep guide', async () => {
  text(1.3);
  await show();
  expect(words()).toEqual(['Turkey Sweet Potato Skillet', '45 min \u00b7 36 g protein \u00b7 1,511\u00a0kcal', 'Contains dairy.']);
  expect(StyleSheet.flatten(screen.getByTestId('stylec-thumb', { includeHiddenElements: true }).props.style)).toMatchObject({ width: 52, height: 52 });
});

it.each<[string, Partial<LibraryRecipe>, 'protein' | 'servings' | undefined, string[], string]>([
  ['the second words of the Prep guide', {}, 'servings', ['45 min \u00b7 4 servings', '1,511', 'kcal'], '45 min, 4 servings, 1,511 kcal'],
  ['one serving', { servings: 1 }, 'servings', ['45 min \u00b7 1 serving', '1,511', 'kcal'], '45 min, 1 serving, 1,511 kcal'],
  ['overnight', { tags: ['breakfast', 'overnight'] }, undefined, ['Overnight \u00b7 36 g protein', '1,511', 'kcal'], 'Overnight, 36 g protein, 1,511 kcal'],
  ['no time', { cook_time_min: null }, undefined, ['36 g protein', '1,511', 'kcal'], '36 g protein, 1,511 kcal'],
  ['no protein', { protein: null }, undefined, ['45 min', '1,511', 'kcal'], '45 min, 1,511 kcal'],
  ['no kcal', { calories: null }, undefined, ['45 min \u00b7 36 g protein'], '45 min, 36 g protein'],
  ['stored zeros', { calories: 0, protein: 0 }, undefined, ['45 min \u00b7 0 g protein', '0', 'kcal'], '45 min, 0 g protein, 0 kcal'],
])('1: %s', async (_, more, second, line, said) => {
  await show(more, second);
  expect(words()).toEqual(['Turkey Sweet Potato Skillet', ...line.slice(0, 1), 'Contains dairy.', ...line.slice(1)]);
  expect(screen.getByRole('button').props.accessibilityLabel).toBe(`Turkey Sweet Potato Skillet, ${said}, Contains dairy.`);
});

it('1: without a number, a tag or a declaration only the title and the allergen line stand', async () => {
  await show({ tags: null, prep_time_min: null, cook_time_min: null, calories: undefined, protein: undefined, allergens: null, allergens_declared: null });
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
