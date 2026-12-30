/**
 * Meal editor (MEALBUILD 1/2, MOCK-K5 Style C): one of the coach's meals on
 * coach/meal-templates, opened from Programs > Meals (New meal, or a meal).
 * Name, the note clients see, and calories and macros inside backend main's
 * limits. Save creates or updates; Archive is the route's soft delete.
 *
 * MEAL-FOODS-M (owner #203-E207): a meal is built from foods, and its four
 * numbers are the sum of them. Without foods they are typed, as whole kcal
 * and grams. The foods go with the save only when the coach changed them:
 * the server tells every client on a plan with the meal when a list differs.
 *
 * MEAL-FOODS-PLAN-M: opened from a day plan (`from`) it shows the food limits of that plan's clients, and a new meal goes
 * into the plan: two saves, the meal and then its place, and a second try never makes a second meal (meals/planSlots). A
 * change of a meal that stands in other plans too asks: in all of them, or a new meal in this one place of this plan.
 * MEAL-PLAN-SAFE-M: archived on another device meanwhile, the page stays until it is left; an error belongs to the last try.
 *
 * PLAN-SWAPS-COACH-M (Style 1 "Meal page", PICK #ALM-P3): the editor is the meal page: Options for clients, the
 * Recipe card and Details; one request on Save meal carries the whole option list and the recipe (R2).
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { usePreventRemove } from '@react-navigation/native';
import type { CreateMealTemplateInput, DailyMealPlan, MealTemplate, MealTemplateItem } from '../../api/mealTemplatesApi';
import { RECIPES_CAN_BE_WRITTEN } from '../../config/recipesAvailability';
import {
  useArchiveMealTemplate,
  useDailyMealPlan,
  useDailyMealPlans,
  useMealTemplates,
  useUpdateMealTemplate,
} from '../../hooks/useMealTemplates';
import { layout, radius, semantic, spacing, typography } from '../../theme/tokens';
import type { SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/ThemeProvider';
import { Screen, useScreenInsets } from '../../ui/layout/Screen';
import { PrimaryButton, TextLink } from '../../ui/buttons/PrimaryButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { firstPortion } from '../../utils/log/firstPortion';
import { foodOfLine, itemsToSend, joinShortNames, mealSum } from '../../utils/log/mealFoods';
import type { ProgramsScreenProps, ProgramsStackParamList } from './programs/types';
import { LoadFailed, Masthead, count, httpStatus, macroLine, mealStyles as ms, num } from './meals/mealUi';
import { optionRows, saveRefused } from './meals/mealLinks';
import { useAnsweredOnce, useCoachRecipes } from './meals/coachRecipes';
import { OptionsBlock, RecipeCard, blockTitle, card as panel } from './meals/MealEditorBlocks';
import { FoodAmountPage, MealFoodsBlock, SWAP, amountOf, type FoodAmount } from './meals/MealFoodsBlock';
import { PlanFoodLimits } from './meals/FoodLimitsNote';
import { useNewMeal, usePlanSlots, useReadPlans } from './meals/planSlots';

/** Backend main's CreateMealTemplateDto maxima. */
const LIMITS = { calories_kcal: 2000, protein_g: 300, carbs_g: 400, fats_g: 200 } as const;
const OVER = 'Up to 2,000 kcal, 300 g protein, 400 g carbs and 200 g fat.';
const NOT_IN_LIST = 'This meal is not in your list. It may have been archived on another device.';
type Nav = ProgramsScreenProps<'MealEditor'>['navigation'];
type Params = NonNullable<ProgramsStackParamList['MealEditor']>;
const holds = (meal: MealTemplate) => (plan: DailyMealPlan) => plan.slots.some((slot) => slot.meal_template_id === meal.id);

/**
 * 6: how many of the coach's plans hold this meal. The plans could not be read: that a change reaches clients, and no number.
 * Opened from a day plan (`planId`) Save meal asks (4), so nothing is said here while that plan has the meal.
 */
function useReach(meal: MealTemplate | undefined, planId?: string) {
  const plans = useDailyMealPlans();
  const answered = useAnsweredOnce(plans);
  if (!meal) return undefined;
  if (!answered) return plans.isError && !planId ? 'A change reaches every client on a day plan with this meal.' : undefined;
  const held = (plans.data ?? []).filter(holds(meal));
  const many = held.length;
  if (held.some((plan) => plan.id === planId)) return undefined;
  return many ? `In ${count(many, 'day plan', 'day plans')}. A change reaches every client on ${many === 1 ? 'it' : 'them'}.` : undefined;
}

/**
 * PLAN-SWAPS-COACH-M (Style 1 "Meal page", PICK #ALM-P3): an existing meal opens only from a list read that is fresh
 * or answered on this visit (R5). The gate is latched, so a later re-read, stale flag or failure never unmounts the
 * form under the pickers.
 */
export default function CoachMealTemplatesScreen({ route, navigation }: ProgramsScreenProps<'MealEditor'>) {
  const { semanticColors: sc } = useTheme();
  const list = useMealTemplates();
  const answered = useAnsweredOnce(list);
  const mealId = route.params?.mealId;
  const found = answered ? list.data?.find((m) => m.id === mealId) : undefined;
  const [kept, setKept] = useState(found); // archived elsewhere, it leaves the list and not the page
  if (found && found !== kept) setKept(found);
  const meal = found ?? (kept?.id === mealId ? kept : undefined);
  if (!mealId || meal) {
    // Another meal is another form: the router gives an open page the meal of a row that was tapped right after the first.
    return <MealForm key={mealId} meal={meal} live={list.data} answered={answered} params={route.params} navigation={navigation} sc={sc} />;
  }
  const loading = !answered && !list.isError;
  return (
    <Screen edges={['bottom']} contentStyle={{ gap: spacing.lg }}
      footer={loading ? <Footer archive held saving={false} disabled onSave={() => undefined} onArchive={() => undefined} /> : undefined}>
      <Masthead title="Meal" onBack={() => navigation.goBack()} />
      {answered && list.data ? (
        <Text style={[typography.body, { color: sc.textMuted }]}>{NOT_IN_LIST}</Text>
      ) : list.isError ? <LoadFailed title="This meal didn’t load." error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} /> : (
        <View accessible accessibilityLabel="Loading the meal" style={st.stack}>
          {[panel, panel, [ms.card, { backgroundColor: sc.bgSurface, borderColor: sc.border }]].map((look, i) => (
            <View key={i} style={[look, st.still]}>
              {[0.45, 0.8, 0.6].map((w) => <View key={w} style={[st.bar, { width: `${w * 100}%`, backgroundColor: sc.border }]} />)}
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}

/** 4: does the save change anything? Foods are sent only when they differ. */
const differs = (sends: Partial<CreateMealTemplateInput>, was: MealTemplate) => {
  const had = { ...was, description: was.description ?? '', swap_template_ids: was.swap_template_ids ?? [], recipe_id: was.recipe_id ?? null };
  return (Object.keys(sends) as (keyof CreateMealTemplateInput)[]).some((key) => JSON.stringify(sends[key]) !== JSON.stringify(had[key]));
};

/**
 * R13: Archive this meal beside Save meal in one row (a New meal has Save meal only); a refused save says why above it.
 * Archive is off only while a request runs or the meal loads (`held`), not whenever Save meal is (FIX-PSCM-1 N1).
 */
function Footer({ archive, held, saving, disabled, onSave, onArchive, line }: { archive: boolean; held?: boolean; saving: boolean;
  disabled: boolean; onSave: () => void; onArchive: () => void; line?: string }) {
  const { semanticColors: sc } = useTheme();
  return (
    <View testID="meal-footer" style={st.footer}>
      {line ? (
        <View accessible accessibilityRole="alert" style={st.alert}>
          <Ionicons name="alert-circle-outline" size={18} color={semantic.danger.border} style={st.alertGlyph} />
          <Text style={[typography.bodySmall, ms.fill, { color: sc.textPrimary }]}>{line}</Text>
        </View>
      ) : null}
      <View testID="meal-footer-row" style={st.footerRow}>
        {archive ? <View style={st.archive}><TextLink label="Archive this meal" align="start" onPress={onArchive} disabled={held || saving} /></View> : null}
        <PrimaryButton label="Save meal" wrap testID="meal-save" disabled={disabled} loading={saving} haptic={false} onPress={onSave}
          style={archive ? st.save : ms.fill} />
      </View>
    </View>
  );
}

function MealForm({ meal, live, answered, params: { from, picked } = {}, navigation, sc }: { meal?: MealTemplate; live?: MealTemplate[]; answered: boolean;
  params?: Params; navigation: Nav; sc: SemanticTokens }) {
  const onDone = () => navigation.goBack();
  const newMeal = useNewMeal();
  const slots = usePlanSlots(from?.planId);
  const planName = useDailyMealPlan(from?.planId).data?.name;
  const readPlans = useReadPlans();
  const reach = useReach(meal, from?.planId);
  const updateMut = useUpdateMealTemplate();
  const archiveMut = useArchiveMealTemplate();
  const recipes = useCoachRecipes();
  const [typedName, setName] = useState(meal?.name);
  const [description, setDescription] = useState(meal?.description ?? '');
  const [calories, setCalories] = useState(meal ? String(meal.calories_kcal) : '');
  const [protein, setProtein] = useState(meal ? String(meal.protein_g) : '');
  const [carbs, setCarbs] = useState(meal ? String(meal.carbs_g) : '');
  const [fats, setFats] = useState(meal ? String(meal.fats_g) : '');
  const [options, setOptions] = useState<string[]>(meal?.swap_template_ids ?? []);
  const [recipeId, setRecipeId] = useState<string | null>(meal?.recipe_id ?? null);
  const [editing, setEditing] = useState(false);
  const [opened] = useState(meal); // `meal` follows the list, which another device may change
  const [kept, setKept] = useState(opened?.items); // the foods the server has: those it was opened with, or a new meal was made with
  const [foods, setFoods] = useState<MealTemplateItem[]>(opened?.items ?? []);
  const [amount, setAmount] = useState<FoodAmount | null>(null);
  const name = typedName ?? joinShortNames(foods.map((food) => food.name)); // a new meal is called by its foods until a name is typed
  // What stood in the boxes without a hand of the coach: nothing, or the sum of the foods the meal was opened with.
  const [untyped] = useState(() => (mealSum(meal?.items) ? [calories, protein, carbs, fats] : ['', '', '', '']).join());
  // R3: a picker hands its pick back through the params once (keyed by `at`); every typed field stays.
  const applied = useRef<number>(undefined);
  useEffect(() => {
    if (!picked || picked.at === applied.current) return;
    applied.current = picked.at;
    if (picked.options) setOptions(picked.options);
    if (picked.recipeId !== undefined) setRecipeId(picked.recipeId);
    const { foods: added, swap } = picked;
    if (added) setFoods((before) => (swap === undefined ? [...before, ...added] : before.flatMap((food, i) => (i === swap ? added : [food]))));
    navigation.setParams({ picked: undefined }); // taken: a form that is drawn anew does not take them again
  }, [picked, navigation]);
  const scroll = useRef<ScrollView>(null);
  const nameField = useRef<TextInput>(null);
  const detailsY = useRef(0);
  // #ALM-E40 (F03, F08, F10): once no more of the masthead shows than the strip would cover, the strip takes its place,
  // pinned under the top inset, so the page below sits under it as the frames draw.
  const insetTop = useScreenInsets().top;
  const [mastEnd, setMastEnd] = useState(0);
  const [stripH, setStripH] = useState(0);
  const [pinned, setPinned] = useState(false);

  const styles = useMemo(() => makeFormStyles(sc), [sc]);
  const pending = newMeal.isPending || slots.isPending || readPlans.isPending || updateMut.isPending || archiveMut.isPending;
  const failed = newMeal.error ?? updateMut.error ?? archiveMut.error;
  const gone = !!meal && !!live && !live.some((m) => m.id === meal.id); // archived elsewhere while it is open here
  // Null without foods, or when one of them has no numbers: then the typed ones count.
  const sum = mealSum(foods);
  const items = itemsToSend(opened?.items, foods);
  const words = { name: name.trim(), description: description.trim(), swap_template_ids: options, recipe_id: recipeId };
  const input: CreateMealTemplateInput = {
    ...words,
    ...(sum ?? {
      calories_kcal: parseInt(calories, 10) || 0,
      protein_g: parseInt(protein, 10) || 0,
      carbs_g: parseInt(carbs, 10) || 0,
      fats_g: parseInt(fats, 10) || 0,
    }),
    ...(items ? { items } : null),
  };
  // Foods that count and did not change stay on the server with their numbers, as another device may have saved them.
  const sends: Partial<CreateMealTemplateInput> = sum && !items ? words : input;
  const boxes: [string, (n: string) => string][] = [[calories, (n) => `${n} kcal`], [protein, (n) => `P ${n}`], [carbs, (n) => `C ${n}`], [fats, (n) => `F ${n}`]];
  const typed = sum && boxes.map(([box]) => box).join() !== untyped
    ? boxes.filter(([box]) => box).map(([box, say]) => say(num(Number(box)))).join(' · ') : '';
  const over = (Object.keys(LIMITS) as (keyof typeof LIMITS)[]).some((k) => input[k] > LIMITS[k]);

  const canSave =
    name.trim().length > 0 &&
    (!!sum || boxes.every(([box]) => parseInt(box, 10) >= 0)) &&
    !over &&
    !pending;

  // Foods that are new, changed or gone are lost with the page: every way off it asks, once at a time (the swipe too). While they
  // are on their way to the server the page is held without a word, and so is every save of a page opened from a plan; a save or an
  // archive that went through closes it.
  const [closed, setClosed] = useState(0);
  const asking = useRef(false);
  const running = useRef(false); // two taps before the button is off are one
  usePreventRemove((!!itemsToSend(kept, foods) || (!!from && pending)) && !closed, ({ data }) => {
    if (pending || asking.current) return;
    asking.current = true;
    const stay = () => { asking.current = false; };
    Alert.alert('Leave without saving?', undefined, [
      { text: 'Stay', style: 'cancel', onPress: stay },
      // This page and no other: `dispatch` adds the page, `target` is its stack.
      { text: 'Leave', style: 'destructive', onPress: () => { stay(); navigation.dispatch({ ...data.action, target: navigation.getState().key }); } },
    ], { onDismiss: stay });
  });
  const planId = opened ? undefined : from?.planId;
  useEffect(() => {
    if (closed) { if (planId) navigation.popTo('DayPlanBuilder', { planId }, { merge: true }); else navigation.goBack(); }
  }, [closed, planId, navigation]);
  /** An error belongs to the last try: a new one begins without it. */
  const forget = () => [newMeal, slots, updateMut, archiveMut].forEach((save) => save.reset());
  const run = async (work: () => Promise<unknown>) => {
    if (running.current) return;
    running.current = true;
    forget();
    try {
      await work();
      void HapticService.success();
      setClosed((times) => times + 1);
    } catch {
      void HapticService.error();
    }
    running.current = false;
  };
  const copied = useRef(false);
  /** A new meal, and what stands on the page as one (4); opened from a plan it goes into that place. */
  const make = async () => {
    if (opened && !copied.current) await slots.look(opened.id);
    const id = await newMeal.mutateAsync({ input: foods.length ? { ...input, items: foods } : input, like: opened });
    copied.current = !!opened;
    setKept(foods);
    if (from) await slots.put(id, from, true, opened?.id);
  };
  const change = () => run(() => (opened ? updateMut.mutateAsync({ id: opened.id, input: sends }) : make()));
  /** 4, 8: a meal of a day plan that stands in other plans too is changed in all of them, or in that plan alone. */
  const ask = async (was: MealTemplate) => {
    if (running.current || asking.current) return;
    asking.current = true;
    forget();
    const answer = (then?: () => Promise<void>) => () => { asking.current = false; void then?.(); };
    const held = (await readPlans.mutateAsync().catch(() => undefined))?.filter(holds(was));
    if (held && held.length < 2) { answer(change)(); return; }
    const all = !held ? 'all of them' : held.length === 2 ? 'both' : `all ${held.length}`;
    // On another device the meal left this plan, or the plan was archived: there is no place here to change it alone.
    const here = held ? held.find((plan) => plan.id === from?.planId)?.name : planName ?? 'this plan';
    Alert.alert(held ? `This meal is in ${held.length} day plans` : 'This meal may be in other day plans',
      `${held ? '' : 'They could not be read. '}Save the change in ${all}${here ? `, or only in ${here}` : ''}?`, [
        { text: `In ${held ? all : 'all'} plans`, onPress: answer(change) },
        ...(here ? [{ text: `Only in ${here.length > 20 ? 'this plan' : here}`, onPress: answer(() => run(make)) }] : []),
        { text: 'Cancel', style: 'cancel', onPress: answer() },
      ], { onDismiss: answer() });
  };
  const save = () => {
    void HapticService.mediumImpact();
    // The new meal was made and the plan did not take it: the answer is given, this goes on with that meal (5).
    if (copied.current) void run(make);
    else if (from && opened && differs(sends, opened)) void ask(opened);
    else void change();
  };
  const archive = () => meal && Alert.alert(`Archive ${meal.name}?`,
    'It leaves your meal list. Day plans that use it keep it until you swap it.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Archive', onPress: () => void run(() => archiveMut.mutateAsync(meal.id)) },
    ]);
  const note = description.trim();
  const removeFood = (line?: MealTemplateItem) => setFoods((before) => before.filter((food) => food !== line));
  const addFoods = (swap?: number) => navigation.navigate('MealFoods', { mealName: typedName?.trim(), foods, swap, planId: from?.planId });
  const swapFood = (line?: MealTemplateItem) => { if (line) addFoods(foods.indexOf(line)); };
  const openFood = (line: MealTemplateItem) => {
    const food = mealSum([line]) && foodOfLine(line);
    if (food) setAmount(amountOf(food, firstPortion(food, null, null), line));
    else Alert.alert(`Remove ${line.name}?`, undefined, [{ text: 'Keep it', style: 'cancel' }, { text: SWAP, onPress: () => swapFood(line) }, { text: 'Remove', onPress: () => removeFood(line) }]);
  };

  return (
    <Screen
      edges={['bottom']}
      scroll={false}
      contentStyle={st.bare}
      footer={<Footer archive={!!meal} saving={pending} disabled={!canSave} line={pending ? undefined : failed ? (gone && httpStatus(failed) === 404 ? `That did not save. ${NOT_IN_LIST}` : saveRefused(failed)) : slots.said}
        onArchive={archive} onSave={save} />}
    >
      <ScrollView ref={scroll} testID="meal-scroll" style={st.fill} contentContainerStyle={[st.content, styles.page]}
        keyboardShouldPersistTaps="handled" keyboardDismissMode="interactive" showsVerticalScrollIndicator={false} scrollEventThrottle={16}
        onScroll={(e) => setPinned(mastEnd > 0 && e.nativeEvent.contentOffset.y >= mastEnd - stripH)}>
      <View testID="meal-masthead" style={st.mast} onLayout={(e) => setMastEnd(e.nativeEvent.layout.y + e.nativeEvent.layout.height)}>
      <Masthead title={<Text accessibilityRole="header" style={[ms.title, styles.title, { color: sc.textOnAccent }]}>{meal?.name ?? 'New meal'}</Text>}
        sub={sum || canSave || pending ? macroLine(input) : undefined} onBack={onDone}
        trailing={(
          <Pressable accessibilityRole="button" accessibilityLabel="Edit details" hitSlop={8} style={styles.edit}
            onPress={() => { scroll.current?.scrollTo({ y: Math.max(0, detailsY.current - stripH), animated: true }); nameField.current?.focus(); }}>
            <Text style={[typography.body, styles.under, { color: sc.textOnAccent }]}>Edit details</Text>
          </Pressable>
        )}>
        {note ? <Text style={[styles.note, { color: sc.textOnMastheadMuted }]}>{`“${note}”`}</Text> : null}
      </Masthead>
      </View>
      {from ? <PlanFoodLimits planId={from.planId} short /> : null}
      <MealFoodsBlock foods={foods} typed={typed} reach={reach} over={sum && over ? OVER : undefined} held={pending} onOpen={openFood} onAdd={() => addFoods()} />
      <OptionsBlock rows={optionRows(options, live, answered)} editing={editing} held={pending} onEditing={setEditing} onChange={setOptions}
        onAdd={() => navigation.navigate('MealOptionsPicker', { mealId: meal?.id, mealName: name.trim(), chosen: options })} />
      {/* COACH-FIRST-DAY-M (owner #203-E221): no block about recipes until they can be made (RECIPES_CAN_BE_WRITTEN); a meal saved with one keeps it. */}
      {RECIPES_CAN_BE_WRITTEN || recipeId || meal?.recipe_id ? (
        <RecipeCard recipeId={recipeId} mine={recipes.mine} error={recipes.failed ? recipes.read.error : null}
          retry={() => void recipes.read.refetch()} retrying={recipes.read.isFetching} onRemove={() => setRecipeId(null)}
          onPick={() => navigation.navigate('MealRecipePicker', { mealId: meal?.id, mealName: name.trim(), recipeId })} />
      ) : null}
      <View style={panel} onLayout={(e) => { detailsY.current = e.nativeEvent.layout.y; }}>
        <Text accessibilityRole="header" style={[blockTitle, { color: sc.textPrimary }]}>Details</Text>
        <FormField label="Name" sc={sc}>
          <TextInput
            ref={nameField}
            accessibilityLabel="Name"
            value={name}
            onChangeText={setName}
            onBlur={() => { if (!meal && !name.trim()) setName(undefined); }}
            placeholder="Chicken and rice bowl"
            placeholderTextColor={sc.textMuted}
            style={styles.input}
            maxLength={120}
          />
        </FormField>

        <FormField label="Your note · clients see it" sc={sc}>
          <TextInput
            accessibilityLabel="Your note, clients see it"
            value={description}
            onChangeText={setDescription}
            placeholder="A short note your clients will see"
            placeholderTextColor={sc.textMuted}
            style={styles.input}
            maxLength={500}
            multiline
          />
        </FormField>

        {sum ? null : (
          <>
            <Text style={[typography.h4, styles.sectionHeading, { color: sc.textPrimary }]}>
              Macros
            </Text>

            <View style={styles.macroRow}>
              <NumField label="Calories (kcal)" value={calories} onChange={setCalories} sc={sc} />
              <NumField label="Protein (g)" value={protein} onChange={setProtein} sc={sc} />
            </View>
            <View style={styles.macroRow}>
              <NumField label="Carbs (g)" value={carbs} onChange={setCarbs} sc={sc} />
              <NumField label="Fat (g)" value={fats} onChange={setFats} sc={sc} />
            </View>
            {over ? (
              <Text accessibilityRole="alert" style={[typography.body, styles.sectionHeading, { color: sc.textPrimary }]}>{OVER}</Text>
            ) : null}
          </>
        )}
      </View>
      </ScrollView>
      <FoodAmountPage at={amount} onChange={setAmount} mealName={name.trim()} label="Save amount" onSwap={swapFood} onRemove={removeFood}
        onSave={(next, line) => setFoods((before) => before.map((food) => (food === line ? next : food)))} />
      {/* Decoration for sighted readers (VoiceOver reads the masthead once); drawn only while pinned. With no name, the macros alone. */}
      <View testID="meal-strip" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" pointerEvents={pinned ? 'auto' : 'none'}
        onLayout={(e) => setStripH(e.nativeEvent.layout.height)}
        style={[st.strip, { backgroundColor: sc.surface.masthead, paddingTop: insetTop + spacing.xs, opacity: pinned ? 1 : 0 }]}>
        <Text style={[typography.body, { color: sc.textOnMastheadMuted }]}>{[name.trim(), macroLine(input)].filter(Boolean).join(' · ')}</Text>
      </View>
    </Screen>
  );
}

function FormField(props: {
  label: string;
  sc: SemanticTokens;
  children: React.ReactNode;
}) {
  return (
    <View style={{ marginTop: spacing.md }}>
      <Text style={[typography.caption, { color: props.sc.textMuted, marginBottom: spacing.xs }]}>
        {props.label}
      </Text>
      {props.children}
    </View>
  );
}

function NumField(props: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  sc: SemanticTokens;
}) {
  const { label, value, onChange, sc } = props;
  return (
    <View style={{ flex: 1, marginRight: spacing.sm }}>
      <Text style={[typography.caption, { color: sc.textMuted }]}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^0-9]/g, ''))}
        keyboardType="number-pad"
        style={{
          borderWidth: 1,
          borderColor: sc.border,
          borderRadius: radius.input,
          minHeight: 44,
          paddingHorizontal: spacing.sm,
          paddingVertical: spacing.xs,
          color: sc.textPrimary,
          backgroundColor: sc.bgSurface,
        }}
        maxLength={5}
      />
    </View>
  );
}

const st = StyleSheet.create({
  // The page scrolls in its own view so the strip can follow it; it draws as Screen's scroll area does.
  bare: { paddingHorizontal: 0, paddingBottom: 0 },
  fill: { flex: 1 },
  content: { flexGrow: 1, paddingHorizontal: layout.gutter },
  mast: { marginHorizontal: -layout.gutter, paddingHorizontal: layout.gutter }, // the masthead keeps its own full bleed
  // S1_F03, F08, F10: the masthead's colour and bottom corners, 2 pt under the inset (the nearest token, 4), 12 pt below.
  strip: { position: 'absolute', top: 0, left: 0, right: 0, paddingHorizontal: layout.gutter, paddingBottom: spacing.md,
    borderBottomLeftRadius: radius.sheet, borderBottomRightRadius: radius.sheet },
  stack: { gap: 14 },
  still: { minHeight: 132 },
  bar: { height: 14, borderRadius: radius.chip },
  footer: { gap: spacing.sm },
  footerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.lg },
  // S1_F01 at 390 / 100% and 320 / 130%: the link keeps its own width (it wraps only when the row is short) and Save
  // meal takes the rest, never narrower than its label.
  archive: { flexShrink: 1 },
  save: { flexGrow: 1, flexShrink: 0 },
  alert: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  // S1_F10 (FIX-PSCM-2, LO B1): the refusal line at the page's 14 pt on 22 pt lines, its glyph at 18 as Line draws one.
  alertGlyph: { marginTop: 2 },
});

function makeFormStyles(sc: SemanticTokens) {
  return StyleSheet.create({
    page: { gap: 14, paddingBottom: spacing.xl },
    edit: { minHeight: layout.touchMin, justifyContent: 'center' },
    under: { textDecorationLine: 'underline' },
    title: { ...typography.h1 }, // S1_F01 draws the meal's name at h1 (32 pt), not the masthead's 40
    note: { fontFamily: typography.display.fontFamily, fontStyle: 'italic', fontSize: 19, lineHeight: 25 },
    input: {
      borderWidth: 1,
      borderColor: sc.border,
      borderRadius: radius.input,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.sm,
      color: sc.textPrimary,
      backgroundColor: sc.bgSurface,
      minHeight: 44,
    },
    sectionHeading: { marginTop: spacing.lg, marginBottom: spacing.sm },
    macroRow: { flexDirection: 'row', marginTop: spacing.sm },
  });
}
