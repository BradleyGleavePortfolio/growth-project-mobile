/**
 * One day of the client's food log (FoodLogReviewSection). FAST-FOOD-M (owner #DYN-E125): a meal is one row, "Breakfast" and
 * under it "2 large eggs, 1 slice turkey bacon"; a tap opens its foods, each with its own numbers. The fast of the client's own
 * timer stands over the meal that ended it, "Fasted 13.8 hr": the same for every length, no goal and no remark. A day with
 * a fast and no meal is its date and the line.
 */
import React, { useEffect, useReducer, useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { ClientFast, CoachMealPhoto, RecordedFoodEntry } from '../../../api/coachFoodReviewApi';
import { SpacePhoto } from '../../../components/community/space-chat/SpaceChatRow';
import { PHOTO_WORD } from '../../../components/community/space-chat/SpaceReplyQuote';
import type { ThemeColors } from '../../../theme/ThemeProvider';
import { layout, spacing } from '../../../theme/tokens';
import { eatenWords } from '../../../utils/coach/eatenWords';
import { fastWords, placeFasts, type DayMeal } from '../../../utils/coach/fastBesideMeals';
import { foodEntryTotals, sumFoodEntries } from '../../../utils/coach/foodReview';
import { formatDate } from '../../../utils/date';
import { carbsFatWords, notKnownInEntries, notKnownLine, notKnownOf } from '../../../utils/log/notKnown';
import type { ClientDetailStyles } from './styles';
import { kcalText } from './thisWeek';

const mealLabels: Record<string, string> = {
  breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack',
};
const MINUTE_MS = 60_000;

const macroWords = (protein: number, carbs: number, fat: number, not?: { carbs: boolean; fat: boolean }) =>
  `${protein} g protein, ${carbsFatWords(`${carbs} g`, `${fat} g`, not)}`;
const kcalWords = (foods: RecordedFoodEntry[]) => `${kcalText(Math.round(sumFoodEntries(foods).calories))} kcal`;

/** One food: its own numbers, to a tenth. */
function foodNumbers(food: RecordedFoodEntry): string {
  const { protein, carbs, fat } = foodEntryTotals(food);
  return macroWords(Math.round(protein * 10) / 10, Math.round(carbs * 10) / 10, Math.round(fat * 10) / 10, notKnownOf(food.food_item));
}
/** Of a day or a meal, and what is not known of how many foods. */
function sumNumbers(foods: RecordedFoodEntry[]): string {
  const { protein, carbs, fat } = sumFoodEntries(foods);
  const without = notKnownLine(notKnownInEntries(foods));
  return `${macroWords(Math.round(protein), Math.round(carbs), Math.round(fat))}${without ? `. ${without}` : ''}`;
}

/** The foods of a day by meal. They come in the order of the day (groupRecordedMeals). */
function mealsOf(foods: RecordedFoodEntry[]): DayMeal[] {
  const meals = new Map<string, RecordedFoodEntry[]>();
  for (const food of foods) meals.set(food.meal_type, [...(meals.get(food.meal_type) ?? []), food]);
  return [...meals].map(([type, mine]) => ({ type, foods: mine }));
}

/**
 * COACH-MEAL-PHOTO-M (203-D8): the client's meal photo, drawn exactly as a space photo (SpacePhoto). The box hides
 * itself from screen readers, so this wrapper says space's word "Photo". A picture that fails (its signed link
 * expired) shows the empty frame and asks the section to re-read once; a fresh link remounts this (key = url).
 */
function MealPhoto({ id, photo, onError }: { id: string; photo: CoachMealPhoto; onError: () => void }) {
  const [failed, setFailed] = useState(false);
  return (
    <View accessible accessibilityLabel={PHOTO_WORD} testID={`coach-meal-photo-${id}`} style={{ marginBottom: spacing.xs }}>
      <SpacePhoto image={failed ? { ...photo, url: null } : photo} testID={`coach-meal-photo-box-${id}`}
        imageTestID={`coach-meal-photo-image-${id}`} onError={failed ? undefined : () => { setFailed(true); onError(); }} />
    </View>
  );
}

/** "Fasted 13.8 hr". One that runs counts on while the page is open. */
function FastLine({ fast, colors }: { fast: ClientFast; colors: ThemeColors }) {
  const [, tick] = useReducer((n: number) => n + 1, 0);
  const runs = !fast.end_time;
  useEffect(() => {
    if (!runs) return undefined;
    const timer = setInterval(tick, MINUTE_MS);
    return () => clearInterval(timer);
  }, [runs]);
  const words = fastWords(fast, Date.now());
  return words === null ? null : (
    <View accessible accessibilityLabel={words} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <Ionicons name="timer-outline" size={16} color={colors.textMuted} />
      <Text style={{ flexShrink: 1, fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500', color: colors.textPrimary }}>{words}</Text>
    </View>
  );
}

interface Looks { colors: ThemeColors; styles: ClientDetailStyles }

function MealRow({ meal: { type, foods }, fasts, onPhotoError, colors, styles }: { meal: DayMeal; fasts: ClientFast[]; onPhotoError: () => void } & Looks) {
  const [open, setOpen] = useState(false);
  const many = foods.length > 1;
  const [name, kcal, eaten] = [mealLabels[type] ?? 'Meal', kcalWords(foods), eatenWords(foods)];
  const numbers = many ? sumNumbers(foods) : foodNumbers(foods[0]);
  const row = (
    <>
      <View style={styles.logHeader}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
          <Text style={styles.logMeal}>{name}</Text>
          {many ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.textMuted} /> : null}
        </View>
        <Text style={styles.logCalories}>{kcal}</Text>
      </View>
      <Text style={[styles.logFood, { lineHeight: 22 }]}>{eaten}</Text>
      {foods.map((food) => (food.photo ? <MealPhoto key={`${food.id}:${food.photo.url ?? 'none'}`} id={food.id} photo={food.photo} onError={onPhotoError} /> : null))}
      <Text style={styles.logMacros}>{numbers}</Text>
    </>
  );
  return (
    <View style={styles.logItem}>
      {fasts.map((fast) => <View key={fast.id} style={{ marginBottom: 8 }}><FastLine fast={fast} colors={colors} /></View>)}
      {many ? (
        <TouchableOpacity
          onPress={() => setOpen(!open)}
          style={{ minHeight: layout.touchMin }}
          accessibilityRole="button"
          accessibilityLabel={`${name}, ${kcal}. ${eaten}. ${foods.some((f) => f.photo) ? `${PHOTO_WORD}. ` : ''}${numbers}`}
          accessibilityState={{ expanded: open }}
        >
          {row}
        </TouchableOpacity>
      ) : row}
      {foods.map((food) => (food.notes ? <Text key={food.id} style={styles.logMacros}>Client note: {food.notes}</Text> : null))}
      {many && open ? (
        <View style={{ marginTop: 12, paddingLeft: 12, borderLeftWidth: 2, borderLeftColor: colors.border, gap: 12 }}>
          {foods.map((food) => (
            <View key={food.id}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12, marginBottom: 2 }}>
                <Text style={{ flexShrink: 1, fontFamily: 'Inter_500Medium', fontSize: 14, fontWeight: '500', color: colors.textPrimary }}>{eatenWords([food])}</Text>
                <Text style={[styles.logMacros, { color: colors.textPrimary }]}>{kcalWords([food])}</Text>
              </View>
              <Text style={styles.logMacros}>{foodNumbers(food)}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function FoodLogDay({ day, meals: foods, fasts, goal, onPhotoError, colors, styles }: {
  /** The client's own day, YYYY-MM-DD. */
  day: string;
  meals: RecordedFoodEntry[];
  /** The fasts of this day. */
  fasts: ClientFast[];
  /** The goal in kcal, null when none is set. */
  goal: number | null;
  /** A photo's link has expired. */
  onPhotoError: () => void;
} & Looks) {
  const meals = mealsOf(foods);
  const place = placeFasts(fasts, meals);
  if (meals.length === 0) {
    return (
      <View style={styles.foodReviewDayCard}>
        <Text style={[styles.foodReviewDayDate, { marginBottom: 12 }]}>{formatDate(day)}</Text>
        <View style={{ gap: 12 }}>{[...place.now, ...place.after].map((fast) => <FastLine key={fast.id} fast={fast} colors={colors} />)}</View>
      </View>
    );
  }
  const own = (list: ClientFast[]) => list.map((fast) => <View key={fast.id} style={styles.logItem}><FastLine fast={fast} colors={colors} /></View>);
  return (
    <View style={styles.foodReviewDayCard}>
      <View style={styles.foodReviewDayHeader}>
        <Text style={styles.foodReviewDayDate}>{formatDate(day)}</Text>
        <Text style={styles.foodReviewDayTotal}>{kcalWords(foods)}</Text>
      </View>
      <Text style={[styles.logMacros, { marginBottom: 8 }]}>{sumNumbers(foods)}</Text>
      {goal != null && goal > 0 ? (
        <Text style={[styles.logMacros, { marginBottom: 8 }]}>{Math.round((sumFoodEntries(foods).calories / goal) * 100)}% of the goal</Text>
      ) : null}
      {own(place.now)}
      {meals.map((meal) => (
        <MealRow key={meal.type} meal={meal} fasts={place.over.get(meal.type) ?? []} onPhotoError={onPhotoError} colors={colors} styles={styles} />
      ))}
      {own(place.after)}
    </View>
  );
}
