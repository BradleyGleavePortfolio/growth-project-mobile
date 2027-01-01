/**
 * BOWL-PHONE: the place of the builder's own drawings in the food search and the day: the meal with its picks in it, and one
 * part. Decorative: the words beside it say the food. BOWL-PAGES brings the drawings; until then the app's plain line drawings.
 */
import React from 'react';
import { View } from 'react-native';
import type { BuiltMeal, Menu } from '../../lib/builtMeal/types';
import { colors, radius } from '../../theme/tokens';
import FoodDrawing from '../FoodDrawing';

const tile = (size: number, round: boolean, kind: 'bowl' | 'plate') => (
  <View style={{ width: size, height: size, borderRadius: round ? size / 2 : radius.input, backgroundColor: colors.cream, alignItems: 'center', justifyContent: 'center' }}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <FoodDrawing kind={kind} size={size * 0.625} />
  </View>
);

export default function MealDrawing({ size }: { menu: Menu; meal?: BuiltMeal; size: number }) {
  return tile(size, true, 'bowl');
}

export function PartDrawing({ menu, part, size }: { menu: Menu; part: string; size: number }) {
  return tile(size, false, menu.parts[part]?.kind === 'meat' ? 'plate' : 'bowl');
}
