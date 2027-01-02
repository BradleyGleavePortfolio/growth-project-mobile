/**
 * FirstDay: a day of Food with nothing to build it from, no coach's plan and no usual day (C2 Style C, C_first). FOOD-DAY-ONE-M
 * (owner #ALM-E206 "past day food logs pages - approved"): the same page for any date, so yesterday and tomorrow look as today
 * does, without the now line and the sentence about a usual day to come. Two more days are this page: the plan that did not
 * load (`notice` over the search, the day's meals under it) and the day that did not load (`failed`: the search and the
 * links, nothing said about its meals; only foods still on this phone for it, or saved from it since, are shown, with no total).
 */
import React, { useState } from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import HapticPressable from '../../HapticPressable';
import { useTheme } from '../../../theme/ThemeProvider';
import type { FoodLog, MealType } from '../../../types';
import { joinNames, type DaySlot } from '../../../utils/log/foodDay';
import { buildTimeline, clockOf, mealOfClock } from '../../../utils/log/foodTimeline';
import type { FoundPhoto } from '../../../utils/log/mealPhotoLinks';
import type { FoodDayViewProps, Styles } from '../FoodDayView';
import DayTotalsLine from './DayTotalsLine';
import { builtWords } from '../../builtMeal/BuiltTile';
import MealTile from './MealTile';
import { Mark, extraRow, foodRows, head, n, nowRow, offlineLine, photoRow, workoutRow } from './dayRows';

// C_first: the three meals of a first day, each one tap from the search sheet. GOAL-930-M (D2): `word` is what
// C_first writes in the time gutter beside the meal while it has nothing logged (GOAL930-W1 to W3).
const FIRST_MEALS: Array<{ type: MealType; label: string; word: string }> = [
  { type: 'breakfast', label: 'Breakfast', word: 'Morning' }, { type: 'lunch', label: 'Lunch', word: 'Midday' },
  { type: 'dinner', label: 'Dinner', word: 'Evening' },
];
/** Where a usual day mostly has a meal. Only its place on the line: no time is written beside it. */
const USUAL_PLACE: Partial<Record<MealType, string>> = { breakfast: '08:00', lunch: '12:00', dinner: '19:00' };
/** The meal an Add goes to on a day with no clock (any but today): the first of the three with nothing logged. */
const nextFirst = (logs: FoodLog[]): MealType => FIRST_MEALS.find((m) => !logs.some((l) => l.mealType === m.type))?.type ?? 'snack';

type Props = Pick<FoodDayViewProps, 'problem' | 'notes' | 'water' | 'menu' | 'totals' | 'onSomethingElse' | 'onEditFood' | 'onPhotoOfMeal'> & {
  s: Styles;
  masthead: (children: React.ReactNode) => React.ReactNode;
  leftLine: string | null;
  isToday: boolean;
  /** FOOD-DAYS: the week before is on its way, so whether this is a usual day is not known. Today's meals, the now line, the totals
   *  and the water are real; what the week decides is a still block in the usual day's own place. */
  waiting: boolean;
  /** The day itself was not read. */
  failed: boolean;
  /** The coach's plan did not load. */
  notice: React.ReactNode;
  /** FOOD-FIRST: a meal was logged in the week before this day. */
  loggedBefore: boolean;
  /** The day's foods that count in it, and those the server refused (shown marked, counted nowhere). */
  counted: FoodLog[];
  refused: FoodLog[];
  nowMin: number | null;
  workout: { name: string; time: string | null; done: { min: number | null } | null } | null;
  drawn: boolean;
  reduced: boolean;
  /** FOOD-PHOTO-M: the client's photo of these foods (utils/log/mealPhotoLinks). */
  photoOf: (logs: FoodLog[]) => FoundPhoto | null;
};

export default function FirstDay({ s, masthead, leftLine, isToday, waiting: unknown, failed, notice, loggedBefore, counted, refused, nowMin, workout, drawn, reduced, photoOf, ...p }: Props) {
  const { semanticColors: sc } = useTheme();
  const [open, setOpen] = useState<MealType | null>(null);
  const next = nowMin != null ? mealOfClock(nowMin) : nextFirst(counted);
  // FOOD-FIRST (BETTER-13 number 2): nearly everybody searches, so search is the box; typing the numbers, and the photo where
  // the phone has one, are links under it.
  const links = [
    { label: 'Enter manually', onPress: () => p.onSomethingElse(next, undefined, true), testID: 'food-day-first-manual' },
    ...(p.onPhotoOfMeal ? [{ label: 'Photo of a meal', onPress: () => p.onPhotoOfMeal?.(next), testID: 'food-day-first-photo' }] : []),
  ];
  const others = [...counted.filter((l) => !FIRST_MEALS.some((m) => m.type === l.mealType)), ...refused];
  // FIX-930R2 (LO-930R2 B2 = LS-930R2 B1): the first day is the same clock-order timeline as every other day
  // (buildTimeline): a meal eaten before now sits above the now line at its log time, a meal with nothing yet
  // under it in Breakfast, Lunch, Dinner order, other foods at their time, and the day's workout from Train.
  const slots = FIRST_MEALS.map((m): DaySlot => ({ key: `first-${m.type}`, mealType: m.type, label: m.label, name: m.label,
    kcal: 0, protein: 0, carbs: 0, fat: 0, foods: [], logs: counted.filter((l) => l.mealType === m.type), status: null }))
    .map((x) => (unknown && x.logs.length === 0 ? { ...x, time: USUAL_PLACE[x.mealType] } : x));
  const items = buildTimeline({ day: { kind: 'usual', slots: failed ? slots.filter((x) => x.logs.length > 0) : slots, extras: others },
    nowMin: failed ? null : nowMin, workout: failed ? null : workout });

  const upNext = items.find((it) => it.kind === 'slot' && it.slot.logs.length === 0);
  const place = (it: (typeof items)[number], type: MealType) => (
    <View key={type} style={s.row} testID={`food-day-place-${type}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Text style={s.time} />
      <View style={s.rail}><View style={s.line} /><View style={s.mark} /></View>
      <View style={s.body}>
        <View style={[s.paperBone, s.paperBoneShort]} />
        <View style={[s.paperBone, s.waitName]} />
        <View style={[s.paperBone, it === upNext ? s.waitCard : s.waitMeta]} />
      </View>
    </View>
  );
  const meal = ({ mealType: type, label, logs: mine }: DaySlot, min: number | null) => {
    const waiting = mine.filter((l) => l.offline === 'waiting');
    // Nothing yet: the search sheet for this meal. One food: its edit sheet. Two or more: the meal
    // opens to one row per food, as a done plan meal does.
    const several = mine.length > 1;
    const expanded = several && open === type;
    const status = builtWords(mine) ?? (unknown && several ? `${mine.length} foods` : null); // the usual day's own line, so it stays put
    // A day that was not read has no total to say.
    const kcal = mine.length && !failed ? mine.reduce((t, l) => t + l.calories, 0) : null;
    return (
      <View key={type}>
        <HapticPressable intent="light" disableAnimation testID={`food-day-first-${type}`}
          onPress={() => (several ? setOpen(expanded ? null : type) : mine.length === 1 ? p.onEditFood(mine[0]) : p.onSomethingElse(type))}
          accessibilityState={several ? { expanded } : undefined}
          accessibilityRole="button" accessibilityLabel={mine.length ? `${label}. ${joinNames(mine.map((l) => l.foodName))}${kcal != null ? `. ${n(kcal)} kcal` : ''}${waiting.length ? `. ${offlineLine(waiting)}` : ''}` : `${label}. Nothing yet`}
          style={s.row}>
          {/* GOAL-930-M (D2, C_first .c-e .tm): the meal's word until it has a log, then its log time (main), if it was
              written down on its own day. The row's own label says the meal, so the word is not read twice. */}
          {min != null ? <Text style={s.time}>{clockOf(min)}</Text>
            : <Text style={s.time} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">{FIRST_MEALS.find((m) => m.type === type)?.word}</Text>}
          <View style={s.rail}><View style={s.line} /><Mark done={mine.length > 0 && waiting.length === 0} waiting={waiting.length > 0} reduced={reduced}
            style={s.mark} fill={s.markFill} testID={waiting.length ? `food-day-waiting-${type}` : undefined} /></View>
          <View style={[s.body, mine.length > 0 && drawn && s.besideTile]}>
            {head(s, label, kcal)}
            {mine.length ? <Text style={s.serifName}>{joinNames(mine.map((l) => l.foodName))}</Text>
              : <Text style={s.nothing}>Nothing yet</Text>}
            {waiting.length || status ? <Text style={s.meta}>{waiting.length ? offlineLine(waiting) : status}</Text> : null}
          </View>
          {mine.length && drawn ? <MealTile logs={mine} /> : null}
        </HapticPressable>
        {photoRow(s, photoOf(mine), label, drawn)}
        {expanded ? foodRows(s, mine, p.onEditFood) : null}
      </View>
    );
  };

  return (
    <View testID="food-day">
      {masthead(unknown ? (
        <View accessible accessibilityRole="progressbar" accessibilityLabel={`Loading ${isToday ? "today's" : "this day's"} meals`}>
          <View style={[s.bone, s.waitTitle]} />
          <View style={[s.bone, s.waitLines]} />
        </View>
      ) : (
        <>
          <Text style={s.title} accessibilityRole="header">{isToday && !failed ? 'Log what you eat today' : 'Food log'}</Text>
          {failed ? null : <Text style={[s.mastLine, s.mastGap]}>{leftLine ?? 'No target'}</Text>}
        </>
      ))}
      <View style={s.paper} testID="food-day-page">
        {p.problem}
        {notice}
        {p.notes}
        {isToday && !unknown && !failed && !notice && !loggedBefore && counted.length === 0 ? <Text style={s.lead}>After a few days, this page builds your usual day from the meals you repeat.</Text> : null}
        {unknown ? null : (
          <>
            <HapticPressable intent="light" disableAnimation onPress={() => p.onSomethingElse(next, undefined, false)} style={s.search}
              accessibilityRole="search" accessibilityLabel="Search foods..." testID="food-day-first-search">
              <Ionicons name="search-outline" size={22} color={sc.textMuted} />
              <Text style={s.searchText}>Search foods...</Text>
            </HapticPressable>
            <View style={s.underSearch} testID="food-day-first-tools">
              {links.map((l) => (
                <HapticPressable key={l.label} intent="light" disableAnimation onPress={l.onPress} accessibilityRole="button"
                  accessibilityLabel={l.label} testID={l.testID} style={[s.link, s.linkOfTwo]}>
                  <Text style={[s.linkText, links.length > 1 && s.linkTextOfTwo]}>{l.label}</Text>
                </HapticPressable>
              ))}
            </View>
          </>
        )}
        <View style={s.timeline}>
          {items.map((it) => (it.kind === 'now' ? nowRow(s, it.min, () => p.onSomethingElse(next))
            : it.kind === 'extra' ? extraRow(s, it.log, reduced, p.onEditFood, false, photoOf([it.log]), drawn)
              : it.kind === 'workout' ? workoutRow(s, it, reduced)
                : unknown && it.slot.logs.length === 0 ? place(it, it.slot.mealType) : meal(it.slot, it.min)))}
        </View>
        {failed ? null : (
          <>
            <DayTotalsLine s={s} totals={p.totals} onAdd={isToday ? undefined : () => p.onSomethingElse(next)} />
            <View style={s.water}>{p.water}</View>
          </>
        )}
        {p.menu}
      </View>
    </View>
  );
}
