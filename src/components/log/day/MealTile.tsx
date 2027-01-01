/**
 * FOOD-C2-MATCH-M (C_first, C_usual, C_day .c-th): the small drawing beside a logged meal, at the right edge of its row. It
 * shows what kind of food the meal is, by the Add sheet's rule (drawingFor); a meal of several foods shows the one with the
 * most calories. Decorative: the row says the meal's name, so a screen reader passes it by.
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import FoodImage from '../../FoodImage';
import BuiltTile from '../../builtMeal/BuiltTile';
import { drawingFor } from '../../../utils/log/foodDrawing';
import type { FoodLog } from '../../../types';

export const TILE = 52;
/** What the row's words keep free at their right for it (.c-e.ph). */
export const TILE_ROOM = TILE + 10;

/** The tile stands while the name beside it keeps the room of 120 points at 100 percent text; else the name has the whole width. */
export const tileFits = (words: number, textSize: number): boolean => words - TILE_ROOM >= 120 * textSize;

export default function MealTile({ logs }: { logs: FoodLog[] }) {
  const food = logs.reduce((most, l) => (l.calories > most.calories ? l : most));
  const plain = <FoodImage name="" size={TILE} drawn drawing={drawingFor(food.foodName, food.foodItem?.food_group)} drawingSize={36} />;
  return (
    <View style={s.place} pointerEvents="none" testID="food-day-tile">
      {/* No name goes with it: a name can bring a stock photo, and the day draws its foods. The client's own photo lies over it (MealPhoto). */}
      {food.foodItem?.built_at ? <BuiltTile food={food} size={TILE}>{plain}</BuiltTile> : plain}
    </View>
  );
}

const s = StyleSheet.create({ place: { position: 'absolute', right: 0, top: 8 } });
