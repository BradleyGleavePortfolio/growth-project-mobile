/**
 * RECIPES-READY-M: a recipe's row laid out by the installed React Native's own engine (testSupport/phoneScreen.ts), on every common
 * width with every step of larger text: a dot stands only between two words of one line, never at the end of a line or at its start.
 */
import React from 'react';
import { Dimensions, StyleSheet, View, type ViewStyle } from 'react-native';
import { render, screen } from '@testing-library/react-native';
import { onPhone, type Part, type Placed } from '../../../testSupport/phoneScreen';
import type { LibraryRecipe } from '../../../lib/recipeLibrary';
import RecipeRow from '../RecipeRow';

const recipe = (more: Partial<LibraryRecipe>): LibraryRecipe => ({ id: String(more.title), title: 'Stew', library_key: 'tgp/x', tags: ['dinner'], prep_time_min: 15, cook_time_min: 180, servings: 4, calories: 511, protein: 36, carbs: 43, fat: 22, allergens: ['dairy'], allergens_declared: true, ...more });
const ROWS = [recipe({ title: 'As most are' }), recipe({ title: 'Small numbers', calories: 90, protein: 4, carbs: 9, fat: 5, cook_time_min: 0, servings: 1 }), recipe({ title: 'The longest numbers', calories: 1511, protein: 136, carbs: 143, fat: 122, servings: 12 }), recipe({ title: 'No carbs known', carbs: null })];
const own = (part: Part): string => (part.children ?? []).map((c) => (typeof c === 'string' ? c : own(c))).join('').replace(/\u00a0/g, ' ');
const holds = (box: Part, part: Part): boolean => box === part || (box.children ?? []).some((c) => typeof c !== 'string' && holds(c, part));
const lineHigh = (p: Placed) => Number((StyleSheet.flatten(p.part.props.style as object) as { lineHeight: number }).lineHeight);

const SIZES = [320, 360, 375, 384, 390, 412].flatMap((width) => [1, 1.1, 1.15, 1.2, 1.3, 1.5, 2].map((text) => [width, text] as const));
it.each(SIZES)('%i wide, text %f: the numbers, the time and the servings', async (width, fontScale) => {
  const window = { width, height: 780, scale: 3, fontScale };
  Dimensions.set({ window, screen: window });
  await render(<View style={{ paddingHorizontal: 24 }}>{ROWS.map((r) => <RecipeRow key={r.id} recipe={r} servings onPress={() => undefined} />)}</View>);
  const all = onPhone([screen.toJSON()].flat() as unknown as Part[], { width, height: 4000, fontScale });
  const rows = all.filter((p) => p.part.props.accessibilityRole === 'button');
  expect(rows).toHaveLength(ROWS.length);
  const faults = rows.flatMap((row) => {
    const texts = all.filter((p) => p.part.type === 'Text' && holds(row.part, p.part));
    const said = String(row.part.props.accessibilityLabel);
    // What the box around it cuts off is not seen.
    const seen = (p: Placed) => all.every((box) => StyleSheet.flatten(box.part.props.style as ViewStyle | undefined)?.overflow !== 'hidden' || !holds(box.part, p.part) || (p.x >= box.x - 0.5 && p.x + p.width <= box.x + box.width + 0.5));
    const words = texts.filter((p) => /[a-z0-9]/i.test(own(p.part)) && seen(p));
    const dots = texts.filter((p) => own(p.part) === '\u00b7' && seen(p));
    const beside = (dot: Placed, side: -1 | 1) => words.some((p) => Math.abs(p.y - dot.y) < 1 && (side < 0 ? Math.abs(p.x + p.width - dot.x) < 2 : Math.abs(dot.x + dot.width - p.x) < 2));
    return [
      ...dots.filter((dot) => !beside(dot, -1)).map(() => `${said}: a dot at the start of a line`),
      ...dots.filter((dot) => !beside(dot, 1)).map(() => `${said}: a dot at the end of a line`),
      ...dots.filter((dot) => dot.width < 11 * fontScale).map(() => `${said}: a dot without room`),
      ...texts.filter((p) => / \u00b7 /.test(own(p.part)) && p.height > lineHigh(p) * fontScale * 1.5).map((p) => `${own(p.part)}: turns, and a dot stands where it does`),
      ...words.filter((p) => /^[\d,]+ (g|kcal|min|servings?)\b/.test(own(p.part)) && p.height > 20.3 * fontScale * 1.5).map((p) => `${own(p.part)}: broken in two`),
      ...['g protein', 'g carbs', 'g fat', 'servings'].filter((unit) => said.includes(unit) && !words.some((p) => own(p.part).includes(unit))).map((unit) => `${said}: no ${unit}`),
      ...texts.filter((p) => seen(p) && p.x + p.width > width - 23.5).map((p) => `${own(p.part)} passes the edge`),
    ];
  });
  expect(faults).toEqual([]);
});
