/**
 * FoodDayView: the Food tab's day in the picked C2 Style C, "Coach's page" (owner #191-E3 on m#916: "make it
 * exactly as I wanted"; planning/MOCKUP3/C2/index.md sections 3, 5, 6 and 9, frames style-c/C_day, C_over,
 * C_offline, C_loading, C_usual, C_workout, C_first). Behind featureFlags.foodPlanChecklist, the parent flag of
 * every C2 style (section 9); with it off FoodDayGate renders the classic Food log, as on main. FOOD-DAY-ONE-M (owner
 * #ALM-E206): with it on, every day is on this page: any date, a day that did not load, a plan that did not load.
 *
 * A deep-forest masthead carries the day, the coach's note and what is left of the target; a cream paper page
 * (radius 24) over it holds the day as a 24-hour timeline with a time gutter and the now line. Plan meals sit at
 * the coach's time (DailyMealPlanSlot.time_of_day) or, once eaten, at the log time; a meal with no time keeps plan
 * order and shows no time. The workout from Train sits on the same line. Every tap reuses a Food log path owned
 * by LogScreen (plan meal log, repeat a past meal, the search sheet, the edit sheet), so self logging stays open
 * in every state. UI-3c (owner 10-19): every plan for the day shows in the one day; with two or more, the
 * masthead lists each plan with its own dot and note, and each meal carries its plan's tag.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, LayoutAnimation, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Navigation from '@react-navigation/native';
import { CormorantGaramond_400Regular_Italic } from '@expo-google-fonts/cormorant-garamond/400Regular_Italic';
import { useFonts } from '@expo-google-fonts/cormorant-garamond/useFonts';
import api, { logApi } from '../../services/api';
import { mealTemplatesApi } from '../../api/mealTemplatesApi';
import { useMyWorkoutAssignments } from '../../hooks/useWorkoutBuilder';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import HapticPressable from '../HapticPressable';
import PlanFoods from '../mealplan/PlanFoods';
import DayNotice from './day/DayNotice';
import DayTotalsLine, { type DayTotals } from './day/DayTotalsLine';
import FirstDay from './day/FirstDay';
import { builtWords } from '../builtMeal/BuiltTile';
import MealTile, { TILE_ROOM, tileFits } from './day/MealTile';
import { Mark, extraRow, foodRows, head, n, nowRow, offlineLine, photoRow, workoutRow } from './day/dayRows';
import { useEntitlement } from '../../entitlements/EntitlementProvider';
import { HapticService } from '../../ui/haptics/haptics.service';
import { PrimaryButton, useScreenInsets } from '../../ui';
import { loadFailureMessage } from '../../ui/states/QuietStates';
import { useTheme } from '../../theme/ThemeProvider';
import { colors as palette, gold, layout, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { useStatusBarBand } from '../StatusBarBand';
import type { FoodLog, MealType } from '../../types';
import { addDays, formatDate, getTodayString } from '../../utils/date';
import { assignmentDay } from '../../utils/workout/workoutDay';
import { drawnPlanName } from '../../utils/workout/planDisplayName';
import { buildPlanDay, buildUsualDay, dayWord, joinNames, loggedOn, newestReads, nextSlot, weekBefore, type DaySlot, type PastDay } from '../../utils/log/foodDay';
import { buildTimeline, clockOf, dayLeft, mealOfClock, minutesOf, type TimelineItem } from '../../utils/log/foodTimeline';
import { useMealPhotos } from '../../utils/log/mealPhotoLinks';
import type { PlanLink } from '../../utils/log/planLink';
import { hasParts } from '../../utils/log/mealFoods';
import { countsInDay } from '../../utils/log/queuedDay';
import { useOneList } from '../../screens/client/grocery/oneList';
import { changeNote, firstName, mealDoor, updatedSlotIds } from '../../screens/client/mealplan/planMeal';
import { firstNameOrNull } from '../../utils/userName';

// UI-3c board: each plan's own dot, newest plan first (gold, then forest; a third plan takes the dark gold).
const DOTS = [gold[300], palette.cream, gold[700]].map((backgroundColor) => ({ backgroundColor }));
const dotOf = (i = 0) => DOTS[i % DOTS.length];
const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
export interface FoodDayViewProps {
  coached: boolean;
  selectedDate: string;
  foodLogs: FoodLog[];
  eaten: { calories: number; protein: number };
  targets: { calories: number; protein: number } | null;
  /** The day has been read. Without it (and not loading) the page says so with `problem` and keeps every way to log. */
  ready: boolean;
  /** FOOD-DAY-ONE-M: what went wrong with this day's read, with its "Try again" (LogScreen's DayNotice); a day already read keeps its page under it. */
  problem?: React.ReactNode;
  /** FOOD-DAY-ONE-M: the day's carbs and fat, for the line under the last meal. */
  totals?: DayTotals;
  /** The day's log is still loading (LogScreen's first read): the Style C skeleton shows. */
  dayLoading?: boolean;
  saving: boolean;
  notes: React.ReactNode;
  water: React.ReactNode;
  /** RECIPES-FOOD-M: the rows to Recipes and the Prep guide, under the water; under the meals of a day that could not be read. */
  menu?: React.ReactNode;
  /** Minutes after midnight for the now line; the phone's clock by default (tests and renders pass one). */
  nowMin?: number;
  onDateChange: (date: string) => void;
  /** Given while the day shown was opened as today: called with each minute of the clock, so the page can move on at midnight. */
  onMinute?: () => void;
  onLogPlanned: (slot: DaySlot) => void;
  /** Usual day: logs the slot's usual meal again with the same foods and portions. */
  onRepeat: (slot: DaySlot) => void;
  /**
   * Opens the search sheet for this meal; `link` (FOODLINK) is what the sheet's foods are logged for. `manual`
   * (FIX-930R2, LS-930R2 B2): the same sheet opened on its manual entry form (the first day's Enter manually).
   */
  onSomethingElse: (mealType: MealType, link?: PlanLink, manual?: boolean) => void;
  onEditFood: (log: FoodLog) => void;
  /** FOOD-C2-MATCH-M: the first day's "Photo of a meal", for this meal; without it (Android, mealPhotoOffered) no button shows. */
  onPhotoOfMeal?: (mealType: MealType) => void;
  /** MEAL-FOODS-EAT-M: opens the sheet of a plan meal's foods ("Only part of it"); without it no link shows. */
  onPartOf?: (slot: DaySlot) => void;
  /** PLAN-SWAPS-M (R7): opens a plan meal's own page ("Recipe and grocery list"); without it no link shows. */
  onOpenPlanMeal?: (slotId: string) => void;
  /** HOME-NEXT-STEP: the meal Home's button asked for. Taken once (`onAsked`), when the day is there. */
  askedMeal?: MealType;
  onAsked?: () => void;
}

/**
 * The older food log (`children`) is drawn with the switch off only. `known` is false in the first frame, before the phone has
 * read who is signed in: the day waits as its own skeleton, and nothing is read for nobody.
 */
export function FoodDayGate({ on, known = true, children, ...p }: FoodDayViewProps & { on: boolean; known?: boolean; children: React.ReactNode }) {
  if (!on) return <>{children}</>;
  return known ? <FoodDayView {...p} /> : <DaySkeleton isToday={p.selectedDate === getTodayString()} />;
}

/** The phone's clock in minutes, moved on each minute while the day shown is today, or was when it was opened (`onMinute`). */
function useClock(enabled: boolean, onMinute?: () => void): number {
  const [now, setNow] = useState(nowMinutes);
  const told = useRef(onMinute);
  told.current = onMinute;
  useEffect(() => {
    if (!enabled) return undefined;
    setNow(nowMinutes());
    const id = setInterval(() => { told.current?.(); setNow(nowMinutes()); }, 60 * 1000);
    return () => clearInterval(id);
  }, [enabled]);
  return now;
}

/** The forest status bar over the masthead (the coach's page runs to the top edge, as Train's masthead). */
function ForestBandOwner() {
  useStatusBarBand(palette.forest);
  return null;
}
// The band follows screen focus, so it needs a navigator; outside one (a test, a render harness) there is no band.
const NO_NAVIGATION = React.createContext<unknown>(undefined);
function ForestBand() {
  const navigation = React.useContext((Navigation.NavigationContext as React.Context<unknown> | undefined) ?? NO_NAVIGATION);
  return navigation ? <ForestBandOwner /> : null;
}

export default function FoodDayView(p: FoodDayViewProps) {
  const { semanticColors: sc } = useTheme();
  const { fontScale, width } = useWindowDimensions();
  const scale = gutterScale(fontScale);
  const gutter = Math.round(56 * scale);
  // On a narrow phone or at large text the up-next card takes the page's width under the gutter, so its
  // button keeps two lines at most ("Repeat yesterday's breakfast" at 320 wide, 130 percent).
  const wideCard = width - 2 * layout.gutter - gutter - RAIL - 8 < 215 * scale;
  // FOOD-C2-MATCH-M: a logged meal's drawing, while the name beside it keeps its room (large text: the name has it all).
  const drawn = tileFits(width - 2 * layout.gutter - gutter - RAIL - 8, scale);
  const s = useMemo(() => makeStyles(sc, gutter, wideCard), [sc, gutter, wideCard]);
  const { messageCoach } = useEntitlement();
  const insets = useScreenInsets();
  const reduced = useReducedMotion();
  const photoOf = useMealPhotos();
  const [italic] = useFonts({ CormorantGaramond_400Regular_Italic });
  const [open, setOpen] = useState<string | null>(null);
  const today = getTodayString();
  const isToday = p.selectedDate === today;
  const clock = useClock((isToday || !!p.onMinute) && p.nowMin == null, p.onMinute);
  const nowMin = isToday ? p.nowMin ?? clock : null;
  const top = insets.top + layout.statusBarGap;

  const { list: oneList } = useOneList();
  const plan = useQuery({
    queryKey: ['meal-plan', 'today', p.selectedDate],
    queryFn: () => mealTemplatesApi.todayForClient(p.selectedDate).then((r) => r.data),
    staleTime: 5 * 60 * 1000,
    enabled: p.coached,
  });
  const coach = useQuery({
    queryKey: ['clients', 'me', 'coach'],
    queryFn: () => api.get<{ name?: string }>('/v1/clients/me/coach').then((r) => r.data),
    staleTime: 5 * 60 * 1000,
    enabled: p.coached,
  });
  // C_workout: the day's workout from Train, the same read and cache as the Train tab (GET /assignments/me).
  const workouts = useMyWorkoutAssignments();
  // Every plan for the day, newest first as the server orders them; a plan assigned twice shows once.
  const plans = useMemo(() => [...new Map((plan.data?.assignments ?? [])
    .flatMap((a) => (a?.daily_meal_plan ? [[a.daily_meal_plan.id, a.daily_meal_plan] as const] : []))).values()]
    .filter((x) => x.slots.length > 0), [plan.data]);
  // FOODDAY-PLAN-KEEP-M (SWEEP-INT-CLIENT C1): the plan's answer is its data, not isSuccess, so a re-read that fails (the
  // Kitchen, the plan meal page or Food this week reading this shared key offline, a cold start on a saved read that last
  // failed) keeps her plan or her usual day; with no answer yet data is undefined and the error block below shows.
  const usualDay = !p.coached || (plan.data !== undefined && plans.length === 0);
  // The seven days before the shown day, read like the search sheet's Recent (useFoodBrowse). A day
  // that fails to read is as the phone last held it, or left out; with none there is no usual day.
  // UI-3b (owner 10-19): a coached client whose plan read comes back with no plan gets the same usual day.
  const client = useQueryClient();
  const dates = weekBefore(p.selectedDate);
  // FOOD-DAYS: the days the phone holds already, from a read of this day or of another one.
  const held = () => newestReads(client.getQueryCache().findAll({ queryKey: ['food', 'usual-day'] })
    .map((q) => ({ at: q.state.dataUpdatedAt, days: q.state.data as PastDay[] | undefined })));
  const past = useQuery({
    queryKey: ['food', 'usual-day', p.selectedDate],
    enabled: usualDay,
    staleTime: 5 * 60 * 1000,
    // The held days stand in for the week while it is read, when they say what the page is: a usual meal in them stays one
    // with more days; without one, all but one of the days must be here.
    placeholderData: () => {
      const days = held();
      const kept = dates.flatMap((d) => days.get(d) ?? []);
      return kept.length >= dates.length - 1 || buildUsualDay(kept, []).slots.length > 0 ? kept : undefined;
    },
    queryFn: async (): Promise<PastDay[]> => {
      const read = await Promise.allSettled(dates.map((d) => logApi.getDaily(d)));
      return read.flatMap((r, i) => (r.status === 'fulfilled' ? [{ date: dates[i], entries: r.value.data?.entries ?? [] }] : held().get(dates[i]) ?? []));
    },
  });
  // Each food carries the plan or usual meal it was logged for (FOODLINK), so the day is rebuilt from the server's log.
  // A food the server refused ticks off no meal and counts in nothing; it shows with the extras, marked.
  const counted = useMemo(() => p.foodLogs.filter(countsInDay), [p.foodLogs]);
  const refused = useMemo(() => p.foodLogs.filter((l) => !countsInDay(l)), [p.foodLogs]);
  const day = useMemo(() => {
    if (plans.length > 0) return buildPlanDay(plans, counted);
    if (!usualDay) return null;
    const usual = past.data ? buildUsualDay(past.data, counted) : null;
    return usual && usual.slots.length > 0 ? usual : null;
  }, [plans, usualDay, past.data, counted]);
  // PLAN-SWAPS-M (R10, C_changed): the coach's meal changes to today's plan take the note's place (not past the
  // target: main's over line keeps it). A status region, said once on iOS (Android reads the live region); no haptic.
  const changeText = isToday && plans.length > 0 && !dayLeft(p.targets, p.eaten)?.over
    ? changeNote(plan.data?.changes_today, firstName(coach.data?.name)) : null;
  // LO C1: said once per change (its rows, not its words, so the coach's name arriving later says nothing new), once
  // the coach read settles, and only while the Food day is in focus (a refresh while she is on another tab waits).
  const changes = plan.data?.changes_today ?? [];
  const changeKey = `${changes.length}|${changes.reduce((m, c) => (c.changed_at > m ? c.changed_at : m), '')}`;
  const nav = React.useContext((Navigation.NavigationContext as React.Context<unknown> | undefined) ?? NO_NAVIGATION) as
    { isFocused?: () => boolean; addListener?: (event: 'focus', cb: () => void) => () => void } | undefined;
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => nav?.addListener?.('focus', () => setFocusTick((t) => t + 1)), [nav]);
  const said = useRef<string | null>(null);
  useEffect(() => {
    if (!changeText || coach.isLoading || said.current === changeKey || nav?.isFocused?.() === false) return;
    said.current = changeKey;
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(changeText);
  }, [changeText, changeKey, coach.isLoading, nav, focusTick]);
  const workout = useMemo(() => {
    const row = (workouts.data ?? []).find((w) => assignmentDay(w) === p.selectedDate && !(w as { skipped_at?: string | null }).skipped_at);
    const name = row ? drawnPlanName((row.snapshot?.plan_name ?? row.workout_plan?.name ?? '').trim(), 'card') : '';
    return row && name ? { name, time: row.scheduled_time ?? null } : null;
  }, [workouts.data, p.selectedDate]);
  // A refused food sits with the extras at its time, marked (main's OFFLINE-FOOD-M rule).
  const items = useMemo(() => (day ? buildTimeline({ day: refused.length ? { ...day, extras: [...day.extras, ...refused] } : day, nowMin, workout }) : []),
    [day, refused, nowMin, workout]);

  // Section 5: after "Ate it as planned" the now line eases to its new place in 300 ms (Reduce Motion: at once).
  const doneCount = day ? day.slots.filter((x) => x.logs.length > 0).length + day.extras.length : 0;
  const lastDone = useRef(doneCount);
  if (lastDone.current !== doneCount) {
    if (!reduced && lastDone.current < doneCount) LayoutAnimation.configureNext(LayoutAnimation.create(300, 'easeInEaseOut', 'opacity'));
    lastDone.current = doneCount;
  }

  // FOOD-DAYS: the day does not wait for the week before it (FirstDay's `waiting`); only Home's asked meal does, until it is known.
  const waiting = p.ready && usualDay && past.isPending;
  const askedUnknown = !!p.askedMeal && usualDay && (past.isPending || past.isPlaceholderData)
    && !day?.slots.some((x) => x.mealType === p.askedMeal && x.logs.length === 0);
  const loading = !!p.dayLoading || (p.ready && ((p.coached && plan.isLoading) || askedUnknown));
  // HOME-NEXT-STEP: Home's "Log lunch". A lunch of the plan or the usual day still to eat is the day's large card, with its own button;
  // with none, the sheet opens on that meal.
  const [asked, setAsked] = useState<{ meal: MealType; on: string } | null>(null);
  const { askedMeal } = p;
  useEffect(() => {
    if (!askedMeal || loading) return;
    if (p.ready && day?.slots.some((x) => x.mealType === askedMeal && x.logs.length === 0)) setAsked({ meal: askedMeal, on: p.selectedDate });
    else p.onSomethingElse(askedMeal);
    p.onAsked?.();
  }, [askedMeal, loading]); // eslint-disable-line react-hooks/exhaustive-deps -- once for each tap, on the day as it is then
  if (loading) return <DaySkeleton isToday={isToday} />;
  // The plan has no answer yet (react-query's isLoadingError: an error and no data): say so on the page and offer the retry. Not
  // while the day itself was not read: that page has one message, the day's.
  const planNotice = p.ready && p.coached && plan.isLoadingError ? (
    <DayNotice message={loadFailureMessage(plan.error, 'Your meal plan')} onRetry={() => void plan.refetch()} busy={plan.isFetching} testID="food-day-plan-error" />
  ) : null;

  const left = dayLeft(p.targets, p.eaten);
  // FIX-930R1 (LS-930 B1): one target line for every masthead, left or above it; null only with no target. FOOD-DAY-ONE-M: on
  // another day the target is not called today's, and with no target that day still says what was eaten.
  const leftLine = !left ? (!isToday && p.eaten.calories > 0 ? `${n(p.eaten.calories)} kcal and ${n(p.eaten.protein)} g protein eaten.` : null) : left.over
    ? `${n(left.kcal)} kcal above ${isToday ? "today's" : 'the'} target. Protein ${n(left.eatenProtein)} of ${n(left.targetProtein)} g.`
    : `${n(left.kcal)} kcal and ${n(left.protein)} g protein left.`;
  const dayLabel = isToday ? `Today, ${formatDate(p.selectedDate)}` : formatDate(p.selectedDate);
  const forest = sc.textOnAccent;

  const dateRow = (
    <View style={s.dateRow}>
      <HapticPressable intent="light" disableAnimation onPress={() => p.onDateChange(addDays(p.selectedDate, -1))}
        accessibilityRole="button" accessibilityLabel="Previous day" style={s.chevron}>
        <Ionicons name="chevron-back" size={24} color={forest} />
      </HapticPressable>
      <Pressable onPress={() => { void HapticService.softImpact(); p.onDateChange(today); }} accessibilityRole="button"
        accessibilityLabel={isToday ? 'Viewing today' : `Viewing ${dayLabel}, tap to go to today`} style={s.dateLabel}>
        <Text style={s.dateText}>{dayLabel.toUpperCase().replace(/ (\d+)$/, '\u00a0$1')}</Text>
      </Pressable>
      <HapticPressable intent="light" disableAnimation onPress={() => p.onDateChange(addDays(p.selectedDate, 1))}
        accessibilityRole="button" accessibilityLabel="Next day" style={s.chevron}>
        <Ionicons name="chevron-forward" size={24} color={forest} />
      </HapticPressable>
    </View>
  );

  const masthead = (children: React.ReactNode) => (
    <View style={[s.mast, { paddingTop: top }]} testID="food-day-masthead">
      <ForestBand />
      {dateRow}
      {children}
      <View style={s.rule} />
    </View>
  );
  // C_first (coachless, or coached with no plan, and no usual meal yet), a day that did not load, a plan that did not.
  if (!day || !p.ready) {
    return (
      <FirstDay s={s} masthead={masthead} leftLine={leftLine} isToday={isToday} waiting={waiting} failed={!p.ready} problem={p.problem} notice={planNotice} loggedBefore={!!past.data?.some((d) => d.entries.length > 0)} counted={counted} refused={refused}
        nowMin={nowMin} workout={workout} drawn={drawn} reduced={reduced} notes={p.notes} water={p.water} menu={p.menu} totals={p.totals} photoOf={photoOf}
        onSomethingElse={p.onSomethingElse} onEditFood={p.onEditFood} onPhotoOfMeal={p.onPhotoOfMeal} />
    );
  }

  // Up next: the meal Home's button asked for, else the first meal still to eat in clock order (with no times, plan order, as nextSlot).
  const mine = asked?.on === p.selectedDate ? day.slots.find((x) => x.mealType === asked.meal && x.logs.length === 0) : undefined;
  const next = mine ?? items.reduce<DaySlot | null>((f, it) => f ?? (it.kind === 'slot' && it.slot.logs.length === 0 ? it.slot : null), null) ?? nextSlot(day);
  const isPlan = day.kind === 'plan';
  const assigned = plans[0];
  const many = plans.length > 1;
  const yesterday = isToday ? addDays(today, -1) : null;
  const coachFirst = firstNameOrNull(coach.data?.name);
  const note = assigned?.notes?.trim();
  const workoutLine = workout
    ? `Before ${workout.name}${minutesOf(workout.time) != null ? ` at ${clockOf(minutesOf(workout.time) as number)}` : ''}. Logs under Snacks.`
    : null;
  const quote = (t: string) => `\u201C${t}\u201D`;
  const changeLine = changeText ? (
    <Text style={[s.note, italic && s.italic]} accessibilityLiveRegion="polite" testID="food-day-change-note">{changeText}</Text>
  ) : null;
  // PLAN-SWAPS-M (R11): "Updated" on a meal the coach changed today, by slot id; (R7) the plan meals with a recipe.
  const updated = isToday && isPlan ? updatedSlotIds(plan.data?.changes_today, plans) : new Set<string>();
  const recipeOf = new Map(plans.flatMap((x) => x.slots.map((sl) => [sl.id, sl.recipe_id] as const)));
  // The next meal has foods to leave out: its card then has three links, so they are a little smaller.
  const twoLinks = !!(isPlan && p.onPartOf && next && hasParts(next.foods));
  const door = (x: DaySlot, inCard = false) => {
    const words = isPlan && p.onOpenPlanMeal ? mealDoor(recipeOf.get(x.key), x.foods, !!oneList) : null;
    return words ? (
      <View key={`door-${x.key}`} style={inCard ? undefined : s.linkRow}>
        {inCard ? null : <View style={[s.rail, s.nowRail]}><View style={s.line} /></View>}
        <HapticPressable intent="light" disableAnimation onPress={() => p.onOpenPlanMeal?.(x.key)} accessibilityRole="button"
          accessibilityLabel={`${words} for ${x.name}`} testID={`food-day-${recipeOf.get(x.key) ? 'recipe' : 'foods'}-${x.key}`}
          containerStyle={inCard ? undefined : s.linkStart} style={[s.link, !inCard && s.linkStart]}>
          <Text style={[s.linkText, inCard && twoLinks && s.linkTextOfTwo]}>{words}</Text>
        </HapticPressable>
      </View>
    ) : null;
  };
  const tag = (x: DaySlot) => (x.plan ? (
    <View style={s.tag} testID={`food-day-tag-${x.key}`}>
      <View style={[s.dot, dotOf(x.planNo)]} />
      <Text style={s.tagText}>{x.plan}</Text>
    </View>
  ) : null);

  const repeatWords = (x: DaySlot) => (x.usual ? `Repeat ${dayWord(x.usual.meal.date, yesterday)}'s ${x.mealType}` : '');
  const slotRow = (x: DaySlot, min: number | null) => {
    const isDone = x.logs.length > 0;
    const waiting = x.logs.filter((l) => l.offline === 'waiting');
    const built = builtWords(x.logs);
    const sub = isDone ? (waiting.length > 0 ? offlineLine(waiting) : x.status ?? built) : x.usual ? loggedOn(x.usual.days, yesterday)
      : x.label === 'Pre-workout' && workoutLine ? workoutLine : null;
    const name = !isDone && x.usual ? `Your usual: ${x.name}` : x.name;
    const kcal = isDone ? x.logs.reduce((t, l) => t + l.calories, 0) : x.kcal;
    const expanded = open === x.key;
    const marked = updated.has(x.key);
    return (
      <View key={x.key}>
        <HapticPressable intent="light" disableAnimation disabled={!isDone} onPress={() => (built ? p.onEditFood(x.logs[0]) : setOpen(expanded ? null : x.key))}
          accessibilityRole={isDone ? 'button' : 'text'} accessibilityState={isDone ? { expanded } : undefined}
          accessibilityLabel={`${min != null ? `${clockOf(min)}. ` : ''}${x.label}${marked ? ', updated' : ''}. ${name}.${sub ? ` ${sub}.` : ''} ${n(kcal)} kcal${x.plan ? `. From ${x.plan}.` : ''}`}
          style={s.row} testID={`food-day-slot-${x.key}`}>
          <Text style={s.time}>{min != null ? clockOf(min) : ''}</Text>
          <View style={s.rail}><View style={s.line} /><Mark done={isDone && waiting.length === 0} waiting={waiting.length > 0} reduced={reduced} style={s.mark} fill={s.markFill}
              testID={waiting.length > 0 ? `food-day-waiting-${x.key}` : undefined} /></View>
          <View style={[s.body, isDone && drawn && s.besideTile]}>
            {head(s, x.label, kcal, marked ? x.key : undefined)}
            <Text style={s.serifName}>{name}</Text>
            {sub ? <Text style={s.meta}>{sub}</Text> : null}
            {tag(x)}
          </View>
          {isDone && drawn ? <MealTile logs={x.logs} /> : null}
        </HapticPressable>
        {photoRow(s, photoOf(x.logs), x.label, drawn)}
        {door(x)}
        {/* USUAL-AGAIN: a usual meal that is not up next yet, and (LAST-MENDS-2) one that other foods filled, is one tap where it stands. */}
        {x.usual ? (
          <View style={s.linkRow}>
            <View style={[s.rail, s.nowRail]}><View style={s.line} /></View>
            <HapticPressable intent="light" disableAnimation disabled={p.saving} onPress={() => p.onRepeat(x)} accessibilityRole="button"
              accessibilityLabel={repeatWords(x)} accessibilityState={{ disabled: p.saving }} testID={`food-day-repeat-${x.key}`}
              containerStyle={[s.linkStart, s.linkWraps]} style={[s.link, s.linkStart, s.linkRoom]}>
              <Text style={s.linkText}>{repeatWords(x)}</Text>
            </HapticPressable>
          </View>
        ) : null}
        {expanded ? foodRows(s, x.logs, p.onEditFood) : null}
      </View>
    );
  };

  const nextRow = (x: DaySlot, min: number | null) => (
    <View key={x.key} style={s.row} testID="food-day-next">
      <Text style={s.time}>{min != null ? clockOf(min) : ''}</Text>
      <View style={s.rail}><View style={s.line} /><View style={s.halo}><View style={s.ring} /></View></View>
      <View style={s.body}>
        {head(s, x.usual ? `Up next, your usual ${x.mealType}` : `Up next, ${x.label}`, x.kcal, updated.has(x.key) ? x.key : undefined, true)}
        <Text style={s.serifName}>{x.name}</Text>
        {tag(x)}
        <View style={s.card} testID="food-day-card">
          {x.usual ? <Text style={s.cardText}>{loggedOn(x.usual.days, yesterday)}</Text> : <PlanFoods meal={x.name} foods={x.foods} few={5} />}
          {!x.usual && x.label === 'Pre-workout' && workoutLine ? <Text style={s.cardMeta}>{workoutLine}</Text> : null}
          <PrimaryButton label={x.usual ? repeatWords(x) : 'Ate it as planned'} loading={p.saving}
            haptic={false} wrap style={s.cardPrimary} testID="food-day-primary" onPress={() => (x.usual ? p.onRepeat(x) : p.onLogPlanned(x))} />
          <View style={twoLinks ? s.links : undefined}>
            {twoLinks ? (
              <Pressable disabled={p.saving} onPress={() => p.onPartOf?.(x)} accessibilityRole="button" accessibilityLabel="Only part of it"
                accessibilityState={{ disabled: p.saving }} testID="food-day-part" style={[s.link, s.linkOfTwo]}>
                <Text style={[s.linkText, s.linkTextOfTwo]}>Only part of it</Text>
              </Pressable>
            ) : null}
            <Pressable disabled={p.saving} onPress={() => p.onSomethingElse(x.mealType, x.usual ? { fillsUsualMeal: true } : { planSlotId: x.key })}
              accessibilityRole="button" accessibilityLabel="Something else" accessibilityState={{ disabled: p.saving }}
              testID="food-day-something-else" style={twoLinks ? [s.link, s.linkOfTwo] : s.link}>
              <Text style={[s.linkText, twoLinks && s.linkTextOfTwo]}>Something else</Text>
            </Pressable>
          </View>
          {door(x, true)}
        </View>
      </View>
    </View>
  );

  const row = (it: TimelineItem) => {
    if (it.kind === 'now') return nowRow(s, it.min, () => p.onSomethingElse(mealOfClock(it.min)));
    if (it.kind === 'extra') return extraRow(s, it.log, reduced, p.onEditFood, isPlan, photoOf([it.log]), drawn);
    if (it.kind === 'workout') return workoutRow(s, it.name, it.min);
    return it.slot === next ? nextRow(it.slot, it.min) : slotRow(it.slot, it.min);
  };

  return (
    <View testID="food-day">
      {masthead(<>
        {isPlan && assigned && many ? (
          <>
            <Text style={s.title} accessibilityRole="header">
              {coachFirst ? `${coachFirst}'s plans${isToday ? ' for today' : ''}` : joinNames(plans.map((x) => x.name))}
            </Text>
            {changeLine}
            {/* One line per plan, newest first, each with its own dot; a coach's note sits under its own plan. */}
            {plans.map((x, i) => (
              <View key={x.id} style={s.planRow} testID={`food-day-plan-${x.id}`}>
                <View style={[s.dot, s.planDot, dotOf(i)]} />
                <View style={s.grow}>
                  <Text style={s.mastMuted}>{x.name}</Text>
                  {x.notes?.trim() ? <Text style={[s.note, italic && s.italic]}>{quote(x.notes.trim())}</Text> : null}
                </View>
              </View>
            ))}
          </>
        ) : isPlan && assigned ? (
          <>
            <Text style={s.title} accessibilityRole="header">{coachFirst ? `${coachFirst}'s plan${isToday ? ' for today' : ''}` : assigned.name}</Text>
            {left?.over && isToday ? <Text style={[s.note, italic && s.italic]}>{`Tomorrow starts fresh at ${n(left.target)} kcal.`}</Text>
              : changeText ? changeLine : note ? <Text style={[s.note, italic && s.italic]}>{quote(note)}</Text> : null}
          </>
        ) : (
          <Text style={s.title} accessibilityRole="header">Your usual day</Text>
        )}
        <View style={[s.progress, (left?.over || !isPlan) && s.progressStack]}>
          <View style={s.segs} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {/* Done meals fill from the left, as C_day draws them. */}
            {[...day.slots].sort((a, b) => Number(b.logs.length > 0) - Number(a.logs.length > 0))
              .map((x) => <View key={x.key} style={[s.seg, x.logs.length > 0 && s.segDone]} />)}
          </View>
          {isPlan ? (
            <Text style={s.mastLine}>{leftLine ?? ''}</Text>
          ) : (
            <Text style={s.mastLine}>{`Built from the meals you logged this week.${p.targets?.calories ? ` ${n(p.targets.calories)} kcal target.` : ''}`}</Text>
          )}
        </View>
      </>)}

      <View style={s.paper} testID="food-day-page">
        {p.problem}
        {p.notes}
        <View style={s.timeline}>{items.map(row)}</View>
        {/* With no now line (another day) the extras still get their Add, under the day. */}
        <DayTotalsLine s={s} totals={p.totals} onAdd={nowMin == null ? () => p.onSomethingElse(next?.mealType ?? 'snack') : undefined} />
        <View style={s.water}>{p.water}</View>
        {p.menu}
        {isPlan || p.coached ? null : (
          <View style={s.quiet} testID="food-day-join">
            <Text style={s.eyebrow}>MEAL PLANS COME FROM A COACH</Text>
            <Text style={s.small}>A coach can build your day here, meal by meal. Your own logging stays open.</Text>
            <HapticPressable intent="light" onPress={messageCoach} style={s.outline} accessibilityRole="button"
              accessibilityLabel="Join a coach" testID="food-day-join-coach">
              {/* The app's "Join a coach" (JoinCoachState, JoinCoachBanner): the coach-code path. */}
              <Text style={s.outlineText}>Join a coach</Text>
            </HapticPressable>
          </View>
        )}
      </View>
    </View>
  );
}

export type Styles = ReturnType<typeof makeStyles>;

/**
 * FOODEDIT-C-M: the older food log (the switch off) stands on this page's own masthead and paper
 * (LogScreen): the small line, which is the page's header, the screen's own day and number, the gold line, the paper.
 */
export function FoodDayFrame({ eyebrow, masthead, children, testID }: { eyebrow: string; masthead: React.ReactNode; children: React.ReactNode; testID: string }) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => makeStyles(sc, 0), [sc]);
  return (
    <>
      <View style={s.mast} testID={`${testID}-masthead`}>
        <ForestBand />
        <Text style={[s.dateText, s.frameLine]} accessibilityRole="header">{eyebrow}</Text>
        {masthead}
        <View style={s.rule} />
      </View>
      <View style={s.paper} testID={`${testID}-page`}>{children}</View>
    </>
  );
}

/** C_loading: the masthead and four timeline rows as still blocks (no shimmer), read once. */
function DaySkeleton({ isToday }: { isToday: boolean }) {
  const { semanticColors: sc } = useTheme();
  const { fontScale } = useWindowDimensions();
  const top = useScreenInsets().top + layout.statusBarGap;
  const s = useMemo(() => makeStyles(sc, Math.round(56 * gutterScale(fontScale))), [sc, fontScale]);
  return (
    <View testID="food-day-loading" accessible accessibilityRole="progressbar" accessibilityLabel={`Loading ${isToday ? "today's" : "this day's"} meals`}>
      <View style={[s.mast, { paddingTop: top }]}>
        <ForestBand />
        <View style={[s.bone, s.boneTitle]} />
        <View style={[s.bone, s.boneLine]} />
        <View style={s.rule} />
      </View>
      <View style={s.paper}>
        <View style={s.timeline}>
          {[0, 1, 2, 3].map((i) => (
            <View key={i} style={s.row}>
              <Text style={s.time} />
              <View style={s.rail}><View style={s.line} /><View style={s.mark} /></View>
              <View style={s.body}>
                <View style={[s.paperBone, s.paperBoneShort]} />
                <View style={[s.paperBone, s.paperBoneLong]} />
              </View>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const MARK = 14;
const RAIL = 26;
// FOOD-C2-MATCH-M: the middle of every mark on the rail; the dotted line runs through it, and the gold rule starts there.
const RAIL_MIDDLE = 8;
/** The time gutter grows with the text size so "12:35 pm" never wraps at 130 percent. */
const gutterScale = (fontScale: number) => Math.min(Math.max(fontScale, 1), 1.6);
const makeStyles = (sc: SemanticTokens, gutter: number, wideCard = false) => StyleSheet.create({
  grow: { flex: 1, minWidth: 0 },
  // Masthead (section 3: deep forest, Cormorant-led, gold rule); it runs edge to edge under the page gutters.
  mast: { marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter, paddingBottom: 18 + 4, backgroundColor: palette.forest },
  dateRow: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -10, minHeight: layout.touchMin },
  chevron: { width: layout.touchMin, height: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  dateLabel: { flex: 1, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  dateText: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 13, letterSpacing: 1.98, color: sc.textOnMastheadMuted, textAlign: 'center' },
  frameLine: { textAlign: 'left', marginTop: 8, marginBottom: 4 },
  title: { ...typography.h1, fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', letterSpacing: -0.2, color: sc.textOnAccent, marginTop: 6 },
  note: { ...typography.h3, fontFamily: typography.h2.fontFamily, fontWeight: '400', fontSize: 19, lineHeight: 25, letterSpacing: 0, fontStyle: 'italic', color: sc.textOnMastheadMuted, marginTop: 6 },
  italic: { fontFamily: 'CormorantGaramond_400Regular_Italic', fontStyle: 'normal' },
  mastMuted: { ...typography.bodySmall, color: sc.textOnMastheadMuted },
  mastLine: { ...typography.bodyMd, fontSize: 15, lineHeight: 21, letterSpacing: 0, color: sc.textOnAccent, flexShrink: 1, minWidth: 0 },
  mastGap: { marginTop: 10 },
  progress: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginTop: 10 },
  progressStack: { flexDirection: 'column', alignItems: 'flex-start', gap: 10 },
  segs: { flexDirection: 'row', gap: 4, flexShrink: 0 },
  seg: { width: 18, height: 4, borderRadius: radius.chip, backgroundColor: sc.data.plannedOnDark },
  segDone: { backgroundColor: gold[300] },
  rule: { height: 1, backgroundColor: gold[300], opacity: 0.8, marginTop: 12 },
  planRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginTop: 10 },
  planDot: { marginTop: 7 },
  dot: { width: 8, height: 8, borderRadius: radius.chip },
  tag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', maxWidth: '100%', gap: 8, marginTop: 6,
    paddingLeft: 8, paddingRight: 10, paddingVertical: 1, borderRadius: radius.chip, backgroundColor: palette.cream },
  tagText: { ...typography.caption, letterSpacing: 0, color: sc.textPrimary, flexShrink: 1 },
  // The paper page (radius 24) over the masthead's foot.
  paper: { marginHorizontal: -layout.gutter, marginTop: -18, paddingHorizontal: layout.gutter, paddingTop: 16, paddingBottom: 8,
    backgroundColor: sc.bgPrimary, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, minHeight: 360 },
  lead: { ...typography.bodySmall, fontSize: 15, color: sc.textMuted, marginBottom: 16 },
  timeline: { marginTop: 0 },
  row: { flexDirection: 'row', alignItems: 'stretch', paddingTop: 6, paddingBottom: 12, minHeight: 56 },
  time: { ...typography.bodyMd, fontSize: 12, lineHeight: 16, letterSpacing: 0, width: gutter, textAlign: 'right', color: sc.textMuted, paddingTop: 4 },
  rail: { width: RAIL, marginLeft: 8, alignItems: 'flex-start' },
  line: { position: 'absolute', left: RAIL_MIDDLE - 0.75, top: -6, bottom: -12, borderLeftWidth: 1.5, borderStyle: 'dotted', borderColor: palette.stone },
  mark: { width: MARK, height: MARK, borderRadius: MARK / 2, marginTop: 4, marginLeft: 1, borderWidth: 1.5, borderColor: sc.textMuted,
    backgroundColor: sc.bgPrimary, overflow: 'hidden' },
  markFill: { position: 'absolute', left: -2, top: -2, right: -2, bottom: -2, borderRadius: MARK, backgroundColor: palette.forest },
  halo: { width: MARK + 8, height: MARK + 8, borderRadius: (MARK + 8) / 2, marginTop: 0, marginLeft: -3, alignItems: 'center',
    justifyContent: 'center', backgroundColor: sc.surface.sage },
  ring: { width: MARK, height: MARK, borderRadius: MARK / 2, borderWidth: 2, borderColor: palette.forest, backgroundColor: sc.bgPrimary },
  workoutMark: { width: MARK, height: MARK, borderRadius: 3, marginTop: 4, marginLeft: 1, backgroundColor: gold[300] },
  body: { flex: 1, minWidth: 0 },
  besideTile: { paddingRight: TILE_ROOM },
  eyebrowRow: { flexShrink: 1 },
  eyebrow: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 14, letterSpacing: 1.3, color: sc.textMuted },
  kcal: { ...typography.bodyMd, fontSize: 13, lineHeight: 18, letterSpacing: 0, color: palette.charcoal, fontVariant: ['tabular-nums'] },
  serifName: { ...typography.h3, fontSize: 21, lineHeight: 27, letterSpacing: 0, color: sc.textPrimary, marginTop: 1 },
  sansName: { ...typography.bodyMd, fontSize: 17, lineHeight: 22, letterSpacing: 0, color: sc.textPrimary, marginTop: 1 },
  nothing: { ...typography.body, fontSize: 17, lineHeight: 22, letterSpacing: 0, color: sc.textMuted, marginTop: 1 },
  meta: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: sc.textMuted, marginTop: 2 },
  food: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: layout.touchMin, paddingLeft: gutter, marginTop: -6, marginBottom: 6 },
  small: { ...typography.bodySmall, color: sc.textPrimary },
  smallMuted: { ...typography.bodySmall, color: sc.textMuted, fontVariant: ['tabular-nums'] },
  card: { marginTop: 6, paddingTop: 12, paddingHorizontal: 14, paddingBottom: 6, borderRadius: 16, backgroundColor: palette.nextCard, gap: 4,
    marginLeft: wideCard ? -(gutter + RAIL + 8) : 0 },
  cardText: { ...typography.bodySmall, lineHeight: 22, color: palette.charcoal },
  cardMeta: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: sc.textMuted },
  cardPrimary: { marginTop: 6, paddingHorizontal: 12 },
  link: { minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center', alignSelf: 'center', paddingHorizontal: 8 },
  linkText: { ...typography.bodyMd, color: sc.accentText, textDecorationLine: 'underline' },
  // Side by side while they fit with room between them, else one under the other, each in the middle.
  links: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-around', columnGap: 12 },
  linkOfTwo: { paddingHorizontal: 0 },
  linkTextOfTwo: { fontSize: 15 },
  // FOOD-DAY-ONE-M: the carbs and fat in line with the names, and another day's "Add" where the now line has today's.
  end: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', justifyContent: 'flex-end', minHeight: layout.touchMin, marginTop: -9 },
  endLine: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: sc.textMuted, marginLeft: gutter + 8 + RAIL,
    paddingVertical: 8, flexGrow: 1, flexShrink: 1, flexBasis: 0 },
  // PLAN-SWAPS-M: C_day's "Recipe and grocery list" (style_c.py :157, flex-start under the meal's lines) and C_changed's
  // pill (.c-tag: Inter 600 10/1.4, tracked 1, ink on gold, radius 999, padding 1 7, 6 after the label).
  linkRow: { flexDirection: 'row', paddingLeft: gutter, marginTop: -12 },
  linkStart: { alignSelf: 'flex-start', paddingHorizontal: 0 },
  linkWraps: { flexShrink: 1, minWidth: 0 },
  // USUAL-AGAIN: room around two lines at large letters; one line keeps its 44.
  linkRoom: { paddingVertical: 8 },
  photoLine: { flexDirection: 'row', paddingLeft: gutter, marginTop: -4, paddingBottom: 12 },
  headRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6 },
  pill: { borderRadius: radius.chip, backgroundColor: gold[300], paddingHorizontal: 7, paddingVertical: 1 },
  pillText: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 10, lineHeight: 14, letterSpacing: 1, color: palette.ink },
  nowRow: { flexDirection: 'row', alignItems: 'center', minHeight: layout.touchMin, marginTop: -4, marginBottom: 6 },
  nowTime: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 12, lineHeight: 16, letterSpacing: 0, color: sc.accentText, paddingTop: 0 },
  nowRail: { alignSelf: 'stretch' },
  nowDot: { position: 'absolute', left: RAIL_MIDDLE - 4, top: '50%', marginTop: -3.25, width: 8, height: 8, borderRadius: 4, backgroundColor: gold[300] },
  nowRule: { flex: 1, height: 1.5, marginLeft: RAIL_MIDDLE - RAIL, backgroundColor: gold[300] },
  nowAdd: { minHeight: layout.touchMin, minWidth: layout.touchMin, alignItems: 'flex-end', justifyContent: 'center', paddingLeft: 12 },
  // FOOD-FIRST: the first days' search, a box as wide as the page (corner 16, 1 pt forest), and the links under it.
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, marginTop: 12, paddingHorizontal: 18, paddingVertical: 8,
    borderWidth: 1, borderColor: palette.forest, borderRadius: radius.card },
  underSearch: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 24, marginTop: 4, marginBottom: 8 },
  searchText: { ...typography.body, fontSize: 17, color: sc.textMuted },
  water: { marginTop: 8 },
  quiet: { marginTop: 20, gap: 6 },
  outline: { minHeight: layout.touchMin + 4, marginTop: 6, borderRadius: radius.button, borderWidth: 1, borderColor: palette.forest,
    alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  outlineText: { ...typography.bodyMd, color: sc.accentText },
  // C_loading blocks: still, no shimmer (section 5).
  bone: { borderRadius: radius.button, backgroundColor: sc.data.frameOnDark, opacity: 0.55 },
  boneTitle: { height: 30, width: '70%', marginTop: 56 },
  boneLine: { height: 16, width: '85%', marginTop: 14 },
  paperBone: { height: 12, borderRadius: radius.button, backgroundColor: sc.data.trackLight },
  paperBoneShort: { width: '55%' },
  paperBoneLong: { width: '90%', height: 22, marginTop: 10 },
  // FOOD-DAYS: the places of a usual day on its way: its title, its lines, its next meal's card.
  waitTitle: { height: 30, width: '60%', marginTop: 11, marginBottom: 5 },
  waitLines: { height: 42, width: '85%', marginTop: 24 },
  waitName: { height: 44, width: '90%', marginTop: 10 },
  waitMeta: { width: '70%', marginTop: 10 },
  waitCard: { height: 188, marginTop: 6, borderRadius: 16, marginLeft: wideCard ? -(gutter + RAIL + 8) : 0 },
});
