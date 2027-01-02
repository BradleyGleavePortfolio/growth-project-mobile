/**
 * FOOD-DAY-ONE-M: the rows of the Food day's timeline that its days share (FoodDayView's plan and usual day, day/FirstDay):
 * the mark on the rail, a meal's head, the foods of an opened meal, the now line, the workout from Train and a food that is
 * in no meal. They are drawn in FoodDayView's own styles.
 */
import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import HapticPressable from '../../HapticPressable';
import { colors as palette } from '../../../theme/tokens';
import type { FoodLog } from '../../../types';
import { clockOf, logMinutes } from '../../../utils/log/foodTimeline';
import type { FoundPhoto } from '../../../utils/log/mealPhotoLinks';
import type { Styles } from '../FoodDayView';
import { builtWords } from '../../builtMeal/BuiltTile';
import MealPhoto from './MealPhoto';
import MealTile from './MealTile';

export const n = (v: number) => Math.round(v).toLocaleString('en-US');
/** FOOD-C2-MATCH-M: the number and its KCAL stay on one line together (a no-break space). */
const kcalText = (v: number) => `${n(v)}\u00A0KCAL`;
// OFFLINE-FOOD-M (LS-931 B2): a food saved offline reads as waiting in the plan day too, with the words
// the C2 Style C offline frame draws under its meal (C2-S-15 + C2-S-16; several foods: the plural
// approved #196-E11); a refused one with the app's error title (C2-S-18). Shown, never as synced.
export const offlineLine = (waiting: FoodLog[]) => (waiting.length === 1
  ? `Saved offline. ${waiting[0].foodName} will sync when you reconnect.`
  : `Saved offline. ${waiting.length} foods will sync when you reconnect.`);
const REFUSED = "Couldn't log food";
const MARK_WAITING = { borderStyle: 'dashed' as const, borderColor: palette.charcoal };

/**
 * The timeline mark: filled forest once eaten (fills in 200 ms; Reduce Motion: at once). While a food in it
 * waits to sync it is C_offline's dashed ring (main's OFFLINE-FOOD-M mark), never filled as synced.
 */
export function Mark({ done, waiting = false, reduced, style, fill, testID }:
  { done: boolean; waiting?: boolean; reduced: boolean; style: object; fill: object; testID?: string }) {
  const v = useRef(new Animated.Value(done ? 1 : 0)).current;
  useEffect(() => {
    if (reduced) { v.setValue(done ? 1 : 0); return; }
    Animated.timing(v, { toValue: done ? 1 : 0, duration: 200, useNativeDriver: true }).start();
  }, [done, reduced, v]);
  return (
    <View style={[style, waiting && MARK_WAITING]} testID={testID}>
      <Animated.View style={[fill, { opacity: v, transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }] }]} />
    </View>
  );
}

/** LS C1: the up-next card's head is its own stop; a row's head sits in the row's pressable, whose label says it. */
export const head = (s: Styles, label: string, kcal: number | null, marked?: string, own = false) => (marked ? (
  // C_changed (style_c.py :85, :153): the gold "Updated" pill after the meal's label, before its calories.
  <View style={s.headRow} accessible={own} accessibilityLabel={own ? `${label}, updated${kcal != null ? `, ${n(kcal)} kcal` : ''}` : undefined}>
    <Text style={s.eyebrow}>{label.toUpperCase()}</Text>
    <View style={s.pill} testID={`food-day-updated-${marked}`}><Text style={s.pillText}>UPDATED</Text></View>
    {kcal != null ? <Text style={s.kcal}>{kcalText(kcal)}</Text> : null}
  </View>
) : (
  <Text style={s.eyebrowRow}>
    <Text style={s.eyebrow}>{label.toUpperCase()}</Text>
    {kcal != null ? <Text style={s.kcal}>{` ${kcalText(kcal)}`}</Text> : null}
  </Text>
));

/**
 * A done meal opened: one row per food, each to its edit sheet (amount, meal, delete). FIX-930R1 (LS-930 B2,
 * LO-930 B1): shared by plan and usual meals and the first day's meals, so no meal folds its foods behind one tap.
 */
export const foodRows = (s: Styles, logs: FoodLog[], onEdit: (l: FoodLog) => void) => logs.map((l) => (
  <HapticPressable key={l.id} intent="light" disableAnimation onPress={() => onEdit(l)} style={s.food}
    accessibilityRole="button" accessibilityLabel={`${l.foodName}, ${n(l.calories)} kcal${l.offline ? '. Saved offline' : ''}`}>
    {/* FIX-930R2 (LO-930R2 C2): the rail runs the row's full height, as the now line's, so the dotted line does not break. */}
    <View style={[s.rail, s.nowRail]}><View style={s.line} /></View>
    <Text style={[s.small, s.grow]} numberOfLines={1}>{l.foodName}</Text>
    <Text style={s.smallMuted}>{n(l.calories)}</Text>
  </HapticPressable>
));

/** The now line: the clock in the gutter, a gold rule, and Add (an extra: it never ticks a plan meal). */
export function nowRow(s: Styles, min: number, onAdd: () => void) {
  return (
    <View key="now" style={s.nowRow} testID="food-day-now">
      <Text style={[s.time, s.nowTime]}>{clockOf(min)}</Text>
      <View style={[s.rail, s.nowRail]}><View style={s.line} /><View style={s.nowDot} /></View>
      <View style={s.nowRule} />
      <Pressable onPress={onAdd} accessibilityRole="button" accessibilityLabel={`Add food at ${clockOf(min)}`} testID="food-day-add" style={s.nowAdd}>
        <Text style={s.linkText}>Add</Text>
      </Pressable>
    </View>
  );
}

/** C_workout: the day's workout from Train on the timeline (plan, usual and first days alike). */
export function workoutRow(s: Styles, { name, min, done }: { name: string; min: number | null; done: boolean }, reduced: boolean) {
  return (
    <View key="workout" style={s.row} testID="food-day-workout" accessible
      accessibilityLabel={`${min != null ? `${clockOf(min)}. ` : ''}Workout. ${name}${done ? '. Done' : ''}`}>
      <Text style={s.time}>{min != null ? clockOf(min) : ''}</Text>
      <View style={s.rail}><View style={s.line} />{done ? <Mark done reduced={reduced} style={s.mark} fill={s.markFill} testID="food-day-workout-done" /> : <View style={s.workoutMark} />}</View>
      <View style={s.body}>
        <Text style={s.eyebrow}>WORKOUT</Text>
        <Text style={s.sansName}>{name}</Text>
        {done ? <Text style={s.meta}>Done</Text> : null}
      </View>
    </View>
  );
}

/** FOOD-PHOTO-M: the client's photo of a meal over its drawing, or, where no drawing fits, on a line of its own under the words. */
export const photoRow = (s: Styles, found: FoundPhoto | null, of: string, drawn: boolean) => (found ? (
  <MealPhoto key={found.entryId} found={found} of={of} line={drawn ? undefined : (picture) => (
    <View style={s.photoLine} testID="food-day-photo-line"><View style={[s.rail, s.nowRail]}><View style={s.line} /></View>{picture}</View>
  )} />
) : null);

/** A food in no meal, with the client's photo of it. It has a drawing only under a photo: without one it stays as drawn (C_first, C_over). */
export function extraRow(s: Styles, l: FoodLog, reduced: boolean, onEdit: (l: FoodLog) => void, plan: boolean, found: FoundPhoto | null, drawn: boolean) {
  const tile = drawn && found !== null;
  const min = logMinutes(l);
  // Main's OFFLINE-FOOD-M marks: a waiting food carries the offline line in place of its meal; a refused one
  // says so and shows no number (it counts in nothing).
  const mark = l.offline === 'refused' ? REFUSED : l.offline === 'waiting' ? offlineLine([l]) : null;
  return (
    <View key={l.id}>
      <HapticPressable intent="light" disableAnimation onPress={() => onEdit(l)} style={s.row}
        testID={mark ? `food-day-offline-${l.id}` : `food-day-extra-${l.id}`} accessibilityRole="button"
        accessibilityLabel={l.offline === 'refused' ? `${l.foodName}. ${REFUSED}`
          : `${l.foodName}, logged to ${l.mealType}, ${n(l.calories)} kcal${mark ? '. Saved offline' : ''}`}>
        <Text style={s.time}>{min != null ? clockOf(min) : ''}</Text>
        <View style={s.rail}><View style={s.line} /><Mark done={false} waiting={!!mark} reduced={reduced} style={s.mark} fill={s.markFill} /></View>
        <View style={[s.body, tile && s.besideTile]}>
          <Text style={s.eyebrowRow}>
            <Text style={s.eyebrow}>{plan ? 'EXTRAS, NOT IN THE PLAN' : 'EXTRAS'}</Text>
            {l.offline === 'refused' ? null : <Text style={s.kcal}>{` ${kcalText(l.calories)}`}</Text>}
          </Text>
          <Text style={s.sansName}>{l.foodName}</Text>
          {!mark && builtWords([l]) ? <Text style={s.meta}>{builtWords([l])}</Text> : null}
          <Text style={s.meta}>{mark ?? `Logged to ${l.mealType}`}</Text>
        </View>
        {tile ? <MealTile logs={[l]} /> : null}
      </HapticPressable>
      {photoRow(s, found, l.foodName, drawn)}
    </View>
  );
}
