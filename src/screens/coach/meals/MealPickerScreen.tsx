/**
 * MEALBUILD: Swap a slot's meal or Add a meal (MOCK-K5 Style C "builder" tap
 * map). The pick saves the plan's whole slot list (planSlots.ts).
 * #MEAL-2 (3/3): the coach's own meals first, then the food bank (GET foods/search;
 * a coach passes its student route by role hierarchy). A food becomes one of the
 * coach's meals at the portion picked, then fills the slot.
 * MEAL-FOODS-PLAN-M: "New meal" opens the meal page for this place of the plan. The food bank is the search of the food page
 * (useFoodBank), and a food's meal carries it as a line, as a meal built there.
 * MEAL-PLAN-SAFE-M: the page is held while a pick is saved, as the meal page is; the save that lands closes it.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePreventRemove } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, typography } from '../../../theme/tokens';
import { Screen } from '../../../ui/layout/Screen';
import { TextLink } from '../../../ui/buttons/PrimaryButton';
import HapticPressable from '../../../components/HapticPressable';
import FoodImage from '../../../components/FoodImage';
import OpenFoodFactsCredit from '../../../components/log/OpenFoodFactsCredit';
import QuantityPickerModal from '../../../components/log/QuantityPickerModal';
import { QuietOverline } from '../../../ui/sections/QuietSection';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { useDailyMealPlan, useMealTemplates } from '../../../hooks/useMealTemplates';
import { SLOT_LABELS, type SlotLabel } from '../../../api/mealTemplatesApi';
import { foodRowFacts } from '../../../components/log/FoodSearchView';
import { parseQuantityInput } from '../../../utils/log/macros';
import { foodsOfMeals, mealLine, mealSum } from '../../../utils/log/mealFoods';
import type { SearchResult } from '../../../utils/log/types';
import type { ProgramsScreenProps } from '../programs/types';
import { Chips, FirstCard, LoadFailed, Loading, Masthead, SLOT_NAMES, macroLine, mealStyles as ms, saveFailed, sortedSlots } from './mealUi';
import { PlanFoodLimits } from './FoodLimitsNote';
import { useNewMeal, usePlanSlots } from './planSlots';
import { useFoodBank } from './useFoodBank';

export default function MealPickerScreen({ route, navigation }: ProgramsScreenProps<'MealPicker'>) {
  const { semanticColors: sc } = useTheme();
  const { planId, index } = route.params;
  const plan = useDailyMealPlan(planId);
  const meals = useMealTemplates();
  const planSlots = usePlanSlots(planId);
  const slots = plan.data ? sortedSlots(plan.data) : [];
  // The meal that was tapped, by its row: the plan may be read again under this page, and its places move.
  const [tapped, setTapped] = useState<string>();
  const opened = index === undefined ? undefined : slots[index]?.id;
  if (!tapped && opened) setTapped(opened);
  const [busy, setBusy] = useState(false); // from the tap to the last answer, also between the two saves of a food
  const shown = useRef<(typeof slots)[number]>(undefined);
  const failed = useRef(false); // a save of this page failed: the row it is about may be gone, and the page is still about it
  if (!busy) shown.current = slots.find((x) => x.id === (tapped ?? opened)) ?? (failed.current ? shown.current : undefined);
  const current = shown.current; // while a save runs the page stays as it was: its answer may have that row no more
  const [picked, setKind] = useState<SlotLabel>();
  const kind = picked ?? current?.slot_label ?? SLOT_LABELS.find((k) => !slots.some((x) => x.slot_label === k)) ?? 'snack';
  if (!picked && plan.data) setKind(kind); // the kind the page opened with stays: a plan that is read again under it does not move the place
  const slot = current && SLOT_NAMES[current.slot_label].toLowerCase();
  const newMeal = useNewMeal();
  const own = useMemo(() => foodsOfMeals(meals.data ?? []), [meals.data]);
  const bank = useFoodBank(own.recent, own.frequent);
  const { searchQuery: q, searchResults, didYouMean, searchError } = bank.view;
  const [food, setFood] = useState<SearchResult | null>(null);
  const [qty, setQty] = useState('1');
  const [unit, setUnit] = useState('serving');
  const amount = parseQuantityInput(qty);
  const line = food && amount ? mealLine(food, amount, unit) : null;
  const meal = line && mealSum([line]);
  // The meal DTO's limits, as the meal editor (CoachMealTemplatesScreen).
  const over = !!meal && (meal.calories_kcal > 2000 || meal.protein_g > 300 || meal.carbs_g > 400 || meal.fats_g > 200);

  const running = useRef(false); // two taps before the rows are off are one
  const [closed, setClosed] = useState(false);
  usePreventRemove(busy && !closed, () => undefined);
  // This page and no other, also when a page was opened over it: `dispatch` adds the page, `target` is its stack.
  useEffect(() => { if (closed) navigation.dispatch((state) => ({ type: 'GO_BACK', target: state.key })); }, [closed, navigation]);
  const run = async (work: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    newMeal.reset();
    planSlots.reset();
    try {
      await work();
      void HapticService.success();
      setFood(null);
      setClosed(true);
    } catch {
      void HapticService.error();
      failed.current = true;
      running.current = false;
      setBusy(false);
    }
  };
  const place = { kind, slotId: tapped ?? opened };
  const pick = (id: string) => void run(() => planSlots.put(id, place));
  const addFood = () => {
    if (!food || !line || !meal || over) return;
    const input = { name: line.name.slice(0, 120), ...meal, items: [line] };
    void run(async () => planSlots.put(await newMeal.mutateAsync({ input, of: food.id ?? food.name }), place, true));
  };

  const make = () => {
    if (running.current) return;
    navigation.navigate('MealEditor', { from: { planId, ...place } });
  };

  const list = meals.data;
  const mine = list?.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase()));
  const card = [ms.card, styles.list, { backgroundColor: sc.bgSurface, borderColor: sc.border }];
  const row = (i: number) => [styles.row, i > 0 && { borderTopColor: sc.border, borderTopWidth: StyleSheet.hairlineWidth }];
  const muted = [typography.bodySmall, { color: sc.textMuted }];
  const foods = searchResults.length ? searchResults : didYouMean;
  return (
    <Screen edges={['bottom']} contentStyle={styles.content}
      footer={slot ? <TextLink label={`Remove ${slot}`} onPress={() => void run(() => planSlots.remove(place.slotId as string))} /> : undefined}>
      <Masthead title={slot ? `Swap ${slot}` : 'Add a meal'} sub={plan.data?.name} onBack={() => navigation.goBack()}>
        <Chips items={SLOT_LABELS.map((k): [SlotLabel, string] => [k, SLOT_NAMES[k]])} value={kind} onChange={setKind} again label="Meal" />
      </Masthead>
      <PlanFoodLimits planId={planId} short />
      {planSlots.said ? <Text accessibilityRole="alert" style={[typography.body, { color: sc.textPrimary }]}>{planSlots.said}</Text> : null}
      {!list || !plan.data ? (
        !(meals.error ?? plan.error) ? <Loading label="Loading your meals" /> : (
          <LoadFailed title="Your meals didn’t load." error={meals.error ?? plan.error}
            onRetry={() => { void meals.refetch(); void plan.refetch(); }} retrying={meals.isFetching || plan.isFetching} />
        )
      ) : (
        <>
          <TextInput value={q} onChangeText={bank.view.onSearchChange} placeholder="Search your meals and the food bank" placeholderTextColor={sc.textMuted}
            accessibilityLabel="Search your meals and the food bank" autoCorrect={false} returnKeyType="search" testID="pick-search"
            style={[styles.field, { color: sc.textPrimary, borderColor: sc.border, backgroundColor: sc.bgSurface }]} />
          {!list.length ? (
            <FirstCard title="No meals yet." body="Add the meals you use most, with their calories and macros. Day plans are built from them.">
              <TextLink label="New meal" align="start" disabled={busy} onPress={make} />
            </FirstCard>
          ) : (
            <HapticPressable accessibilityRole="button" accessibilityLabel="New meal" accessibilityState={{ disabled: busy }} disabled={busy} style={styles.add} onPress={make}>
              <Ionicons name="add" size={22} color={sc.accentText} />
              <Text style={[typography.bodyMd, { color: sc.accentText }]}>New meal</Text>
            </HapticPressable>
          )}
          {mine?.length ? (
            <View style={styles.section}>
              <QuietOverline accessibilityRole="header">Your meals</QuietOverline>
              <View style={card}>
                {mine.map((m, i) => {
                  const on = m.id === current?.meal_template_id;
                  return (
                    <HapticPressable key={m.id} accessibilityRole="button" accessibilityLabel={`${m.name}, ${macroLine(m)}`} accessibilityState={{ selected: on, disabled: busy }}
                      disabled={busy} testID={`pick-${m.id}`} onPress={() => pick(m.id)} style={row(i)}>
                      <View style={ms.fill}>
                        <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>{m.name}</Text>
                        <Text style={muted}>{macroLine(m)}</Text>
                      </View>
                      {on ? <Ionicons name="checkmark" size={22} color={sc.accentText} /> : null}
                    </HapticPressable>
                  );
                })}
              </View>
            </View>
          ) : null}
          <View style={styles.section}>
            <QuietOverline accessibilityRole="header">Food bank</QuietOverline>
            {q.length < 2 ? <Text style={muted}>Search above to add a food at the portion you pick.</Text> : null}
            {foods.length && bank.view.correctedQuery ? <Text style={muted}>{`Showing results for “${bank.view.correctedQuery}”`}</Text> : null}
            {searchError ? (
              <>
                <Text accessibilityRole="alert" style={[typography.body, { color: sc.textPrimary }]}>{searchError}</Text>
                <TextLink label="Try again" tone="accent" align="start" onPress={bank.view.onRetrySearch} />
              </>
            ) : null}
            {q.length < 2 || searchError || foods.length ? null : bank.view.searching ? <Loading label="Searching the food bank" />
              : <Text style={muted}>{`No foods match “${q.trim()}”.`}</Text>}
            {didYouMean.length ? <Text style={muted}>Did you mean</Text> : null}
            {foods.length ? (
              <>
                <View style={card}>
                  {foods.map((f, i) => {
                    const facts = foodRowFacts(f);
                    return (
                      <HapticPressable key={`${f.id}-${i}`} accessibilityRole="button" accessibilityLabel={`${f.name}, ${facts.line}, ${facts.kcal} kcal`} accessibilityHint="Opens the portion"
                        accessibilityState={{ disabled: busy }} disabled={busy} testID={`food-${i}`} style={row(i)}
                        onPress={() => { const first = bank.first(f); newMeal.reset(); planSlots.reset(); setQty(String(first.quantity)); setUnit(first.unit); setFood(f); }}>
                        {f.image_url ? <Image source={{ uri: f.image_url }} style={styles.thumb} /> : <FoodImage name={f.name} brand={f.brand ?? undefined} size={44} />}
                        <View style={ms.fill}>
                          <Text style={[typography.bodyMd, { color: sc.textPrimary }]}>{f.name}</Text>
                          <Text style={muted}>{facts.line}</Text>
                        </View>
                        <Text style={muted}><Text style={[styles.kcal, { color: sc.textPrimary }]}>{facts.kcal}</Text> kcal</Text>
                      </HapticPressable>
                    );
                  })}
                </View>
                {foods.some((f) => f.from_open_food_facts) ? <OpenFoodFactsCredit /> : null}
              </>
            ) : null}
          </View>
        </>
      )}
      <QuantityPickerModal visible={!!food} selectedFood={food} quantityInput={qty} selectedUnit={unit} onQuantityChange={setQty}
        onUnitChange={(next, same) => { setUnit(next); setQty(same); }} onConfirm={addFood} onCancel={() => setFood(null)} saving={busy} mealLabel={SLOT_NAMES[kind]}
        confirmLabel="Use this food" emptyHint="Enter a quantity greater than zero to use this food." blocked={over}
        notice={over ? 'Up to 2,000 kcal, 300 g protein, 400 g carbs and 200 g fat.' : newMeal.error ? saveFailed(newMeal.error) : planSlots.said} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { gap: 14, paddingBottom: 24 },
  list: { paddingVertical: 0, paddingHorizontal: 0, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingHorizontal: 16, paddingVertical: 12 },
  field: { ...typography.body, minHeight: 48, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.input },
  add: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  kcal: { fontFamily: typography.micro.fontFamily, fontSize: 16 },
  section: { gap: 8 }, thumb: { width: 44, height: 44, borderRadius: radius.input },
});
