/**
 * MEAL-FOODS-M (owner's sheet 47, frames 2 and 4): the Foods card of the coach's meal page, and the amount of one food, which
 * the meal page and the food page (MealFoodsScreen) both open. Drawing only: the page holds the foods and their amount.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MealTemplateItem } from '../../../api/mealTemplatesApi';
import QuantityPickerModal from '../../../components/log/QuantityPickerModal';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, spacing, typography } from '../../../theme/tokens';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import { parseQuantityInput } from '../../../utils/log/macros';
import { mealLine, mealSum } from '../../../utils/log/mealFoods';
import type { SearchResult } from '../../../utils/log/types';
import { Line, blockTitle, card } from './MealEditorBlocks';
import { macroLine, mealStyles as ms } from './mealUi';

/** The most lines the server takes for one meal (CreateMealTemplateDto, items). */
export const MAX_FOODS = 20;
const FULL = 'Up to 20 foods. Remove one to add another.';
export const SWAP = 'Swap for another food';

/**
 * The first card of the page. `typed` says what the coach had typed before the foods counted; `over` that they are too much;
 * `held` that a save is on its way: no food is added, opened or swapped then; `reach` in how many plans the meal stands.
 */
export function MealFoodsBlock({ foods, typed, over, held, reach, onAdd, onOpen }: {
  foods: MealTemplateItem[]; typed?: string; over?: string; held?: boolean; reach?: string; onAdd: () => void; onOpen: (line: MealTemplateItem) => void;
}) {
  const { semanticColors: sc } = useTheme();
  const full = foods.length >= MAX_FOODS;
  const off = full || held;
  const bare = foods.filter((food) => !mealSum([food])).length;
  const ink = { color: sc.textPrimary };
  const muted = [typography.bodySmall, { color: sc.textMuted }];
  const rule = { borderTopColor: sc.border };
  const add = (
    <Pressable accessibilityRole="button" accessibilityLabel="Add a food" accessibilityState={{ disabled: off }} disabled={off}
      onPress={onAdd} style={({ pressed }) => [st.add, pressed && ms.pressed]}>
      <Ionicons name="add-circle-outline" size={20} color={off ? sc.textMuted : sc.accentText} />
      <Text style={[typography.bodyMd, { color: off ? sc.textMuted : sc.accentText }]}>{foods.length ? 'Add' : 'Add a food'}</Text>
    </Pressable>
  );
  return (
    <View testID="meal-foods" style={[card, st.block]}>
      <View style={st.head}>
        <Text accessibilityRole="header" style={[blockTitle, st.grow, ink]}>Foods</Text>
        {foods.length ? add : null}
      </View>
      {full ? <Line icon="lock-closed-outline">{FULL}</Line> : null}
      {over ? <Text accessibilityRole="alert" style={[typography.body, ink]}>{over}</Text> : null}
      {typed ? <Text style={muted}>{`Counted from the foods now. You had typed ${typed}.`}</Text> : null}
      {bare ? <Text style={muted}>{`${bare === 1 ? 'One food has' : `${bare} foods have`} no numbers, so the numbers you typed count.`}</Text> : null}
      {foods.length ? null : <Text style={muted}>Add foods and the numbers add up by themselves.</Text>}
      <View>{foods.map((food, i) => {
        const numbers = mealSum([food]);
        const [kcal, ...grams] = numbers ? macroLine(numbers).split(' · ') : [null, 'No numbers'];
        const portion = food.portion || (food.grams != null ? `${food.grams} g` : null);
        return (
          <Pressable key={i} testID={`meal-food-${i}`} accessibilityRole="button" disabled={held} onPress={() => onOpen(food)}
            accessibilityLabel={[food.name, portion, kcal, ...grams, kcal && 'opens the amount'].filter(Boolean).join(', ')}
            style={({ pressed }) => [st.row, rule, pressed && ms.pressed]}>
            <View style={st.words}>
              <Text style={[typography.bodyMd, ink]}>{food.name}</Text>
              <Text style={muted}>{[portion, ...grams].filter(Boolean).join(' · ')}</Text>
            </View>
            <View style={st.end}>
              {kcal ? <Text style={muted}><Text style={[st.kcal, ink]}>{kcal.replace(' kcal', '')}</Text> kcal</Text> : null}
              <Ionicons name="chevron-forward" size={20} color={sc.textMuted} />
            </View>
          </Pressable>
        );
      })}</View>
      {foods.length ? null : <View style={[st.addRow, rule]}>{add}</View>}
      {reach ? <Text testID="meal-reach" style={[muted, st.reach, rule]}>{reach}</Text> : null}
    </View>
  );
}

/** One food with the amount typed for it so far; `line` is the food of the meal it stands for, none for a new one. */
export interface FoodAmount { food: SearchResult; quantity: string; unit: string; line?: MealTemplateItem; shown: boolean }
export const amountOf = (food: SearchResult, { quantity, unit }: { quantity: number; unit: string }, line?: MealTemplateItem): FoodAmount =>
  ({ food, quantity: String(quantity), unit, line, shown: true });

/**
 * The portion page of the client's food log over a page of the coach. What it hands back is the line a meal keeps. A food that
 * stands in the meal can be swapped and removed there too.
 */
export function FoodAmountPage({ at, onChange, mealName, label, onSave, onSwap, onRemove, full }: {
  at: FoodAmount | null; onChange: (at: FoodAmount) => void; mealName: string; label: string; onSave: (next: MealTemplateItem, line?: MealTemplateItem) => void;
  onSwap?: (line?: MealTemplateItem) => void; onRemove?: (line?: MealTemplateItem) => void; full?: boolean;
}) {
  const quantity = parseQuantityInput(at?.quantity);
  const stop = full && !!at?.shown; // not while the page slides away: the coach has just added the last one
  const close = () => { if (at) onChange({ ...at, shown: false }); };
  // As its button: a page that slides away takes no tap, for its food may be another by then.
  const link = (words: string, act: (line?: MealTemplateItem) => void) => <TextLink label={words} tone="accent" onPress={() => { if (!at?.shown) return; close(); act(at.line); }} />;
  return (
    <QuantityPickerModal visible={!!at?.shown} selectedFood={at?.food ?? null} quantityInput={at?.quantity ?? ''} selectedUnit={at?.unit ?? 'serving'}
      onQuantityChange={(typed) => { if (at) onChange({ ...at, quantity: typed }); }} onUnitChange={(unit, quantity) => { if (at) onChange({ ...at, unit, quantity }); }}
      onConfirm={() => { if (!at?.shown || quantity == null) return; onSave(mealLine(at.food, quantity, at.unit), at.line); close(); }} onCancel={close}
      confirmLabel={label} emptyHint="Enter a quantity greater than zero to use this food."
      mealLabel={mealName || undefined} blocked={stop} notice={stop ? FULL : null}
      under={onSwap && onRemove ? <View style={st.under}>{link(SWAP, onSwap)}{link('Remove', onRemove)}</View> : undefined} />
  );
}

const st = StyleSheet.create({
  // As the Options card under it (MealEditorBlocks): 4 pt inside top and bottom, rows of 56 pt with a hairline over each.
  block: { paddingVertical: spacing.xs, gap: spacing.xs },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 10 },
  grow: { flexGrow: 1 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: layout.touchMin },
  addRow: { borderTopWidth: StyleSheet.hairlineWidth },
  reach: { borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 12, minHeight: layout.rowMinHeight, paddingVertical: spacing.xs,
    borderTopWidth: StyleSheet.hairlineWidth },
  // The name keeps room for a whole word; where the calories do not fit beside that, they stand under it. A width, not a
  // flexBasis: for the one part of a row that can grow, a phone takes a basis as 0 and never turns the row.
  words: { flex: 1, minWidth: 130 },
  end: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 'auto' },
  under: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 24 }, // side by side, or Swap over Remove
  kcal: { fontFamily: typography.micro.fontFamily, fontSize: 16 },
});
