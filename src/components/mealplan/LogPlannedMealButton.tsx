/**
 * "Log this meal" on a planned meal (ClientDailyMealPlanScreen).
 *
 * One tap adds the meal to today's food log when the plan gives calories,
 * protein, carbs and fat and its slot names a log meal (every plan slot does:
 * pre and post-workout log to Snacks, as the Food day counts them). Otherwise a sheet asks
 * only for what the plan does not say (the meal, a missing value); a missing
 * value is never logged as zero. The write is the Food log's manual-entry path
 * (utils/log/logSubmit): online it creates the food and the entry and offers
 * Undo; offline it queues them exactly like the Food log.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import HapticPressable from '../HapticPressable';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, radius, spacing, typography, type SemanticTokens } from '../../theme/tokens';
import { footerBottomPadding, useScreenInsets } from '../../ui/layout/Screen';
import MealChoiceRow from '../log/MealChoiceRow';
import SheetGrip from '../log/SheetGrip';
import PartOfMealSheet from './PartOfMealSheet';
import { quickAddStyles } from '../log/ManualFoodEntryForm';
import type { MealType } from '../../types';
import type { DailyMealPlanSlot } from '../../api/mealTemplatesApi';
import { MEAL_SECTIONS } from '../../utils/log/types';
import { logMealOfSlot, type MealFood } from '../../utils/log/foodDay';
import { hasParts, type Eaten } from '../../utils/log/mealFoods';
import { uncountAnswered } from '../../utils/log/answeredFood';
import { FoodLogValidationError, submitManualLogOffline, submitManualLogOnlineWithId } from '../../utils/log/logSubmit';
import { logApi } from '../../services/api';
import { notifyPendingFoodLogs } from '../../services/foodLogSync';
import { queryClient } from '../../services/queryClient';
import { isEffectivelyOnline } from '../../hooks/useNetworkStatus';
import { useClientStore } from '../../store/clientStore';
import { readUserCacheSync } from '../../lib/userCache';
import { dayForNewLog } from '../../utils/logDay';
import { track } from '../../lib/analytics';
import { AnalyticsEvents } from '../../analytics/events';
import { HapticService } from '../../ui/haptics/haptics.service';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { errorMessage } from '../../types/common';

export interface PlannedMeal {
  name: string;
  calories?: number | null;
  protein?: number | null;
  carbs?: number | null;
  fat?: number | null;
}

type Field = 'calories' | 'protein' | 'carbs' | 'fat';
type Values = Record<Field, string>;
const FIELDS: Array<[Field, string]> = [
  ['calories', 'Calories'], ['protein', 'Protein (g)'], ['carbs', 'Carbs (g)'], ['fat', 'Fat (g)'],
];

const isAmount = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;
function parseAmount(raw: string): number | null {
  const t = raw.trim().replace(',', '.');
  const n = t ? Number(t) : NaN;
  return isAmount(n) ? n : null;
}

/**
 * The food-log meal a plan slot names, or null when it names none ("09:30"). PREWORKOUT-EATEN-M: a plan slot logs to
 * the meal the Food day's eaten rule counts it under (foodDay.ts logMealOfSlot; pre and post-workout: Snacks).
 */
export function mealTypeForSlot(slot?: string | null): MealType | null {
  const s = (slot ?? '').toLowerCase().replace(/^day\s+\d+\s*[–-]\s*/, '').trim();
  const planned = logMealOfSlot(s);
  if (planned) return planned;
  if (s.startsWith('breakfast')) return 'breakfast';
  if (s.startsWith('lunch')) return 'lunch';
  if (s.startsWith('dinner')) return 'dinner';
  return /\bsnacks?\b/.test(s) ? 'snack' : null;
}

/** A canonical plan slot: its meal template always carries all four values. */
export function plannedMealFromSlot(slot: DailyMealPlanSlot): PlannedMeal {
  const t = slot.meal_template;
  return { name: t.name, calories: t.calories_kcal, protein: t.protein_g, carbs: t.carbs_g, fat: t.fats_g };
}

const mealLabel = (t: MealType) => (MEAL_SECTIONS.find((s) => s.type === t)?.label ?? 'Meal').toLowerCase();
const shown = (v: number | null | undefined) => (isAmount(v) ? String(Math.round(v * 10) / 10) : '');

function sheetProblem(values: Values, type: MealType | null): string | null {
  if ([values.protein, values.carbs, values.fat].some((v) => parseAmount(v) == null)) {
    return 'Enter protein, carbs and fat. Use 0 if there is none.';
  }
  if (parseAmount(values.calories) == null) return 'Enter calories. Use 0 if there is none.';
  return type ? null : 'Choose the meal to add it to.';
}

// Log, Home and Macros read today's food from the shared day store and the
// ['food', 'log', date] query; refresh both after a write.
export function refreshFoodLog() {
  void queryClient.invalidateQueries({ queryKey: ['food', 'log'] });
  const userId = readUserCacheSync()?.id;
  const store = useClientStore.getState();
  if (userId) void store.refreshShownDay(userId, store.selectedDate);
}

type Phase = 'idle' | 'saving' | 'logged' | 'queued' | 'undoing';

/**
 * `planSlotId` (FOODLINK): the coach's plan meal, so the Food tab's checklist ticks that same meal.
 * `planned` (GOAL-927-M, RULING 6): today's next meal on the meal plan draws C2 C_day's filled forest button,
 * "Ate it as planned"; its tap, write, sheet, Undo and accessibility label are the link's.
 * `foods` (MEAL-FOODS-EAT-M): the meal's foods; with two or more that have their numbers, "Only part of it" logs some of them.
 * `eaten` (MEAL-AGAIN-M): the page counts the meal as eaten; `instead` then stands in the button's place (none: the link stays).
 */
export default function LogPlannedMealButton({ meal, slot, planSlotId, planned, foods, eaten = false, instead }: {
  meal: PlannedMeal; slot?: string | null; planSlotId?: string; planned?: boolean; foods?: MealFood[]; eaten?: boolean; instead?: React.ReactNode;
}) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const tiles = useMemo(() => quickAddStyles(sc), [sc]);
  const insets = useScreenInsets();
  const name = meal.name.trim();
  const initial: Values = {
    calories: shown(meal.calories), protein: shown(meal.protein), carbs: shown(meal.carbs), fat: shown(meal.fat),
  };
  const [phase, setPhase] = useState<Phase>('idle');
  const [note, setNote] = useState<string | null>(null);
  const [entryId, setEntryId] = useState<string | null>(null);
  const [loggedTo, setLoggedTo] = useState<MealType>('snack');
  const [sheet, setSheet] = useState(false);
  const [values, setValues] = useState<Values>(initial);
  const [type, setType] = useState<MealType | null>(null);
  // The meal and its foods as they were when "Only part of it" was tapped: what is ticked is what is logged.
  const [part, setPart] = useState<{ meal: Eaten; foods: MealFood[]; type: MealType } | null>(null);
  // No longer eaten, as after a Remove on the Food tab: "Added to today's breakfast" gives way to the button.
  const was = useRef(eaten);
  useEffect(() => { if (was.current && !eaten) setPhase((p) => (p === 'logged' || p === 'queued' ? 'idle' : p)); was.current = eaten; }, [eaten]);
  if (!name) return null;

  const busy = phase === 'saving' || phase === 'undoing';
  const problem = sheetProblem(values, type);

  const log = async (v: Values, t: MealType, foodName = name) => {
    setPhase('saving');
    setNote(null);
    const args = { foodName, ...v, quantity: '1', unit: 'serving', date: dayForNewLog(), mealType: t, link: { planSlotId } };
    try {
      const net = await NetInfo.fetch();
      if (!isEffectivelyOnline({ isOnline: !!net.isConnected, isInternetReachable: net.isInternetReachable })) {
        await submitManualLogOffline(args);
        void notifyPendingFoodLogs();
        setPhase('queued');
      } else {
        const res = await submitManualLogOnlineWithId(args);
        void HapticService.success();
        track(AnalyticsEvents.MEAL_LOGGED, { meal_type: t, source: 'meal_plan' });
        setEntryId(res.entryId);
        setPhase('logged');
        refreshFoodLog();
      }
      setLoggedTo(t);
      setSheet(false);
      setPart(null);
    } catch (err) {
      void HapticService.error();
      setPhase('idle');
      setNote(err instanceof FoodLogValidationError
        ? err.message
        : errorMessage(err, 'This meal was not added. Check the connection and try again.'));
    }
  };

  const onPress = () => {
    const t = mealTypeForSlot(slot);
    if (t && !sheetProblem(initial, t)) {
      void log(initial, t);
      return;
    }
    setValues(initial);
    setType(t);
    setNote(null);
    setSheet(true);
  };

  const close = () => {
    setSheet(false);
    setNote(null);
  };

  const planType = mealTypeForSlot(slot);
  const openPart = foods && planType && hasParts(foods) && !sheetProblem(initial, planType) ? () => {
    setNote(null);
    setPart({ meal: { name, kcal: Number(initial.calories), protein: Number(initial.protein), carbs: Number(initial.carbs), fat: Number(initial.fat) }, foods, type: planType });
  } : null;

  const undo = async () => {
    if (!entryId) return;
    setPhase('undoing');
    setNote(null);
    try {
      await logApi.deleteEntry(entryId);
      uncountAnswered(entryId);
      setEntryId(null);
      setPhase('idle');
      setNote(`Removed from today's ${mealLabel(loggedTo)}.`);
      refreshFoodLog();
    } catch (err) {
      setPhase('logged');
      setNote(errorMessage(err, 'This entry was not removed. Check the connection and try again.'));
    }
  };

  const button = (
    <HapticPressable onPress={onPress} disabled={busy} accessibilityRole="button"
      accessibilityLabel={`Log this meal: ${name}`} accessibilityState={{ disabled: busy, busy }} style={planned ? styles.planned : styles.action}>
      <Text style={planned ? styles.plannedText : styles.link}>{phase === 'saving' ? 'Saving…' : planned ? 'Ate it as planned' : 'Log this meal'}</Text>
    </HapticPressable>
  );
  return (
    <View style={styles.wrap}>
      {phase === 'logged' || phase === 'undoing' ? (
        <View style={styles.row}>
          <Text style={styles.muted} accessibilityLiveRegion="polite">{`Added to today's ${mealLabel(loggedTo)}.`}</Text>
          {entryId ? (
            <HapticPressable onPress={undo} disabled={busy} accessibilityRole="button"
              accessibilityLabel={`Undo, remove ${name} from today's food log`} style={styles.action}>
              <Text style={styles.link}>{phase === 'undoing' ? 'Removing…' : 'Undo'}</Text>
            </HapticPressable>
          ) : null}
        </View>
      ) : phase === 'queued' ? (
        <Text style={styles.muted} accessibilityLiveRegion="polite">
          {`Saved offline. It syncs to today's ${mealLabel(loggedTo)} when the connection returns.`}
        </Text>
      ) : eaten && instead && !busy ? instead : openPart ? (
        <View style={planned ? undefined : styles.row}>
          {button}
          <HapticPressable onPress={openPart} disabled={busy} accessibilityRole="button" accessibilityLabel={`Only part of it: ${name}`}
            accessibilityState={{ disabled: busy }} style={[styles.action, planned && styles.partLink]}>
            <Text style={planned ? styles.partText : styles.link}>Only part of it</Text>
          </HapticPressable>
        </View>
      ) : button}
      {part ? (
        <PartOfMealSheet meal={part.meal} foods={part.foods} saving={busy} failure={note} onClose={() => { setPart(null); setNote(null); }}
          onLog={(eaten) => void log({ calories: shown(eaten.kcal), protein: shown(eaten.protein), carbs: shown(eaten.carbs), fat: shown(eaten.fat) }, part.type, eaten.name)} />
      ) : null}
      {note && !sheet && !part ? <Text style={styles.muted} accessibilityLiveRegion="polite">{note}</Text> : null}
      {sheet ? (
        <Modal visible transparent animationType="fade" onRequestClose={close}>
          <KeyboardAvoidingView style={styles.overlay}>
            <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
            {/* FOODEDIT-C-M: this area's sheet (C2 C_portion): grip, small line, serif name, the one meal choice, the numbers
                in Quick add's tiles, one forest button, one quiet link. It scrolls where the keyboard or large text leaves less room. */}
            <View style={styles.sheet} accessibilityViewIsModal testID="planned-meal-sheet">
              <SheetGrip />
              <ScrollView style={styles.body} contentContainerStyle={[styles.bodyIn, { paddingBottom: footerBottomPadding(insets.bottom) }]}
                keyboardShouldPersistTaps="handled">
                <Text style={styles.overline}>Log this meal</Text>
                <Text style={styles.title} accessibilityRole="header">{name}</Text>
                <Text style={styles.body14}>
                  {FIELDS.some(([f]) => initial[f])
                    ? "Adds one entry to today's food log. Values come from your meal plan; change any that differ."
                    : "Adds one entry to today's food log."}
                </Text>
                <MealChoiceRow value={type} onChange={setType} style={styles.choices} restColor={colors.graphite} />
                {[FIELDS.slice(0, 2), FIELDS.slice(2)].map((pair) => (
                  <View key={pair[0][0]} style={tiles.row}>
                    {pair.map(([f, label]) => (
                      <View key={f} style={tiles.tile}>
                        <Text style={tiles.label}>{label}</Text>
                        <TextInput value={values[f]} onChangeText={(v) => setValues((p) => ({ ...p, [f]: v }))}
                          keyboardType="decimal-pad" accessibilityLabel={label} style={[tiles.input, tiles.amount]} />
                      </View>
                    ))}
                  </View>
                ))}
                {note || problem ? <Text style={[styles.body14, styles.problem]} accessibilityRole="alert">{note || problem}</Text> : null}
                <HapticPressable onPress={() => { if (type && !problem) void log(values, type); }}
                  disabled={!!problem || busy} accessibilityRole="button" accessibilityState={{ disabled: !!problem || busy }}
                  style={[styles.planned, styles.save, (problem || busy) ? styles.saveOff : null]}>
                  <Text style={[styles.plannedText, problem || busy ? styles.saveOffText : null]}>
                    {busy ? 'Saving…' : type ? `Log to ${mealLabel(type)}` : 'Log meal'}
                  </Text>
                </HapticPressable>
                <HapticPressable onPress={close} accessibilityRole="button" style={styles.cancel}>
                  <Text style={styles.cancelText}>Cancel</Text>
                </HapticPressable>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </View>
  );
}

function makeStyles(sc: SemanticTokens) {
  return StyleSheet.create({
    wrap: { alignSelf: 'stretch' },
    row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
    action: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
    link: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', color: sc.accentText },
    // C2 C_day .c-next .btn: filled forest, 54 pt, radius 12, Inter 600 14, 10 pt under the meal's foods.
    planned: {
      minHeight: layout.buttonHeight, borderRadius: radius.button, backgroundColor: sc.accent, alignItems: 'center',
      justifyContent: 'center', alignSelf: 'stretch', paddingHorizontal: spacing.lg, marginTop: 10,
    },
    plannedText: {
      ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 14, lineHeight: 18, letterSpacing: 0.2,
      color: sc.textOnAccent, textAlign: 'center',
    },
    partLink: { alignSelf: 'center', paddingHorizontal: 8, marginTop: 4 },
    partText: { ...typography.bodyMd, color: sc.accentText, textDecorationLine: 'underline' },
    muted: { ...typography.bodySmall, color: sc.textMuted },
    overlay: { flex: 1, justifyContent: 'flex-end', backgroundColor: sc.overlay },
    sheet: {
      backgroundColor: sc.bgPrimary, borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, maxHeight: '92%',
    },
    body: { flexGrow: 0, flexShrink: 1 },
    bodyIn: { paddingHorizontal: layout.gutter },
    // The portion sheet's small line, name and words (QuantityPickerModal), the grey ones in graphite (owner #168-13).
    overline: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', color: colors.graphite, marginBottom: 2 },
    title: { ...typography.h2, color: sc.textPrimary },
    body14: { ...typography.bodySmall, lineHeight: 20, color: colors.graphite, marginTop: 6 },
    choices: { marginTop: 16, marginBottom: 12 },
    problem: { marginTop: 8 },
    save: { marginTop: 16 },
    saveOff: { backgroundColor: sc.disabledBg },
    saveOffText: { color: sc.textOnDisabled },
    cancel: { minHeight: layout.touchMin, justifyContent: 'center', alignSelf: 'center', paddingHorizontal: 4, marginTop: 4 },
    cancelText: { ...typography.body, lineHeight: 22, color: sc.accentText, textDecorationLine: 'underline' },
  });
}
