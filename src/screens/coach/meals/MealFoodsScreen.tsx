/**
 * MEAL-FOODS-M (owner's sheet 47, frame 3): Add foods. The client's food search over the coach's own foods, one food after
 * another. Done, Back and the swipe hand the added foods to the meal page under it, once; the meal page saves them.
 * A food that is not found is typed in (the client's Quick add); it goes into the meal alone, none is made on the server.
 * Opened to swap a food, the first food that is picked takes its place and the coach is back on the meal. With `planId`, a meal
 * opened from a day plan, the food limits of that plan's clients stand under the green top.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Keyboard, Platform, StyleSheet, Text, View, useWindowDimensions, type TextInput } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import type { MealTemplateItem } from '../../../api/mealTemplatesApi';
import FoodSearchView, { type BrowseTab } from '../../../components/log/FoodSearchView';
import ManualFoodEntryForm, { type ManualFields } from '../../../components/log/ManualFoodEntryForm';
import { useMealTemplates } from '../../../hooks/useMealTemplates';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { Screen } from '../../../ui/layout/Screen';
import { parseQuantityInput, pointNumber } from '../../../utils/log/macros';
import { foodsOfMeals, joinShortNames, mealLine, mealSum, shortName } from '../../../utils/log/mealFoods';
import type { ProgramsScreenProps } from '../programs/types';
import { FoodAmountPage, MAX_FOODS, SWAP, amountOf, type FoodAmount } from './MealFoodsBlock';
import { Masthead, macroLine } from './mealUi';
import { PlanFoodLimits } from './FoodLimitsNote';
import { useFoodBank } from './useFoodBank';

const NO_FOODS = { title: 'No foods yet', line: 'Search above. Foods you use in meals will stand here.' };
/** A longer name would push Done off a small phone with large text; then its first words are said, or none. */
const NAME_IN_FOOT = 60;

const GRAMS: Record<string, number> = { g: 1, oz: 28.3495 };
const BLANK: ManualFields = { foodName: '', calories: '', protein: '', carbs: '', fat: '', quantity: '1', unit: 'serving' };
/** The typed food as the line a meal keeps: one serving, the whole portion. Or what is missing, in the words of the client's save (logSubmit). */
function typedLine({ foodName, quantity, unit, ...typed }: ManualFields): MealTemplateItem | string {
  const [many, what] = [parseQuantityInput(quantity), unit.trim() || 'serving'];
  if (!foodName.trim()) return 'A food name is required.';
  if (many == null) return 'Enter a portion quantity greater than zero.';
  const number = (words: string) => (words.trim() ? Number(pointNumber(words)) : NaN);
  const [calories, protein, carbs, fat] = [typed.calories, typed.protein, typed.carbs, typed.fat].map(number);
  const wrong = Object.entries({ Calories: calories, Protein: protein, Carbs: carbs, Fat: fat }).find(([, n]) => !(n >= 0 && n < Infinity));
  if (wrong) return `${wrong[0]} must be zero or a positive number.`;
  const grams = GRAMS[what.toLowerCase()];
  return mealLine({ name: foodName.trim(), calories, protein, carbs, fat, nutrient_basis: 'PER_SERVING', serving_size: `${many} ${what}`,
    ...(grams ? { serving_size_grams: many * grams } : null) }, 1, 'serving');
}

/** The search box has the keyboard. The amount page over this one has a box of its own, which does not count. */
function useTyping(box: React.RefObject<TextInput | null>) {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const ask = () => setTyping(!!box.current?.isFocused());
    // Both: an iPhone may tell of the keyboard before it tells which box is in use. Android has only the second.
    const heard = [Keyboard.addListener('keyboardWillShow', ask), Keyboard.addListener('keyboardDidShow', ask),
      Keyboard.addListener(Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false))];
    return () => heard.forEach((h) => h.remove());
  }, [box]);
  return typing;
}

export default function MealFoodsScreen({ route, navigation }: ProgramsScreenProps<'MealFoods'>) {
  const { semanticColors: sc } = useTheme();
  const { foods, swap, planId } = route.params;
  const old = swap === undefined ? undefined : foods[swap];
  const { data, isError } = useMealTemplates();
  const own = useMemo(() => foodsOfMeals(data ?? []), [data]);
  const bank = useFoodBank(own.recent, own.frequent);
  const [tab, setTab] = useState<BrowseTab>('recent');
  const [added, setAdded] = useState<MealTemplateItem[]>([]);
  const [at, setAt] = useState<FoodAmount | null>(null);
  const [quick, setQuick] = useState(false);
  const [form, setForm] = useState(BLANK); // what is typed stays when the coach goes back to the search, as in the client's own form
  const box = useRef<TextInput>(null);
  const typing = useTyping(box);
  const { height, fontScale } = useWindowDimensions();

  const [left, setLeft] = useState(0); // when the page was left with foods: the meal page takes each moment once
  const leave = () => setLeft((before) => before || Date.now());
  // From the form every way back leads to the search first.
  usePreventRemove(!left && (quick || added.length > 0), () => (quick ? setQuick(false) : leave()));
  useEffect(() => {
    if (left) navigation.popTo('MealEditor', { picked: { foods: added, swap, at: left } }, { merge: true });
  }, [left, added, swap, navigation]);
  const add = (food: MealTemplateItem) => {
    setAdded((before) => [...before, food]);
    setQuick(false);
    bank.view.onClearSearch();
    if (old) leave();
  };

  const full = !old && foods.length + added.length >= MAX_FOODS;
  const label = old ? 'Use this food' : 'Add to meal';
  // Without a name of its own a new meal is called by its foods, here too.
  const mealName = route.params.mealName ?? joinShortNames([...foods, ...added].map((food) => food.name));
  const sum = old ? null : mealSum([...foods, ...added]);
  const numbers = sum ? macroLine(sum) : '';
  const last = added.at(-1)?.name;
  const spoken = last ? `Added ${last}. ${numbers.replace(/ · /g, ', ')}`.trim() : '';
  // An iPhone has no live region: it is told once the amount page has slid away.
  useEffect(() => {
    if (!added.length || Platform.OS !== 'ios') return undefined;
    const t = setTimeout(() => AccessibilityInfo.announceForAccessibilityWithOptions(spoken, { queue: true }), 600);
    return () => clearTimeout(t);
  }, [added.length, spoken]);

  // The green top stands still where there is room for foods under it; on a small phone or with large text it scrolls with them.
  const still = height / (fontScale || 1) >= 600;
  const tight = typing && !still; // the search box would be covered: Done waits for the keyboard to go, and Quick add for two letters
  const low = typing || quick; // the room goes to the foods, or to the form, which has a title of its own
  // A number stays on the line of its letter ("F 10"), and no line starts with a dot.
  const sub = old ? `Instead of ${old.name}` : [mealName, numbers.replace(/ (?=[\dk·])/g, '\u00a0')].filter(Boolean).join('\u00a0· ');
  const top = (
    <View style={st.top}>
      <Masthead title={low ? null : <Text accessibilityRole="header" style={[typography.h1, { color: sc.textOnAccent }]}>{old ? SWAP : 'Add foods'}</Text>}
        sub={low ? undefined : sub || undefined} onBack={() => navigation.goBack()}
        trailing={numbers && (typing || (quick && still)) ? <Text style={[typography.body, st.numbers, { color: sc.textOnMastheadMuted }]}>{numbers}</Text> : undefined} />
      {planId ? <View style={low && height / (fontScale || 1) < 800 && st.away}><PlanFoodLimits planId={planId} short /></View> : null}
    </View>
  );
  const shown = last && [last, shortName(last)].find((name) => name.length <= NAME_IN_FOOT);
  return (
    <>
      <Screen edges={['bottom']} scroll={false} contentStyle={st.page} testID="foods-page" footer={added.length && !quick && !old && !tight ? (
        <>
          {typing ? null : <Text accessibilityLiveRegion="polite" accessibilityLabel={spoken} style={[typography.bodySmall, st.added, { color: sc.textMuted }]}>{shown ? `Added ${shown}.` : 'Added.'}</Text>}
          <PrimaryButton label="Done" testID="foods-done" onPress={leave} />
        </>
      ) : <></>}>
        {still || quick ? top : null}
        <View style={st.list}>
          {quick ? (
            <ManualFoodEntryForm fields={form} confirmLabel={label} onBack={() => setQuick(false)}
              onFieldChange={(field, value) => setForm((before) => ({ ...before, [field]: value }))}
              onSubmit={() => { const food = typedLine(form); if (typeof food === 'string') Alert.alert('Missing info', food); else { setForm(BLANK); add(food); } }} />
          ) : (
            // The key: after each added food the coach is back at the top of the search, wherever the food was found.
            <FoodSearchView key={added.length} over={still ? undefined : <View style={st.over}>{top}</View>} {...bank.view} searchBox={box}
              recentTab={tab} onRecentTabChange={setTab} recentFoods={own.recent} frequentFoods={own.frequent} browseLoading={!data && !isError} browseUnavailable={!data && isError}
              emptyWords={NO_FOODS} onSelectFood={(food) => { Keyboard.dismiss(); setAt(amountOf(food, bank.first(food))); }}
              onEnterManualMode={full || (tight && bank.view.searchQuery.length < 2) ? undefined : (name) => { Keyboard.dismiss(); if (name) setForm((before) => ({ ...before, foodName: name })); setQuick(true); }} />
          )}
        </View>
      </Screen>
      <FoodAmountPage at={at} onChange={setAt} mealName={mealName} label={label} full={full} onSave={add} />
    </>
  );
}

const st = StyleSheet.create({
  page: { paddingBottom: 0 },
  top: { gap: 14 }, // as the pages the coach came from have it between the green top and this line
  away: { display: 'none' }, // on a small phone the foods, or the form, need its room while the coach types
  list: { flex: 1, marginHorizontal: -layout.gutter }, // FoodSearchView keeps the page's margins itself
  over: { paddingHorizontal: layout.gutter },
  numbers: { flexShrink: 1, textAlign: 'right' },
  added: { textAlign: 'center' },
});
