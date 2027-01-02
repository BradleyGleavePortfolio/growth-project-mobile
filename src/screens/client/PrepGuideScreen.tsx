import React, { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  RefreshControl,
  ActivityIndicator,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import { useQuery, useQueries, useMutation, useQueryClient } from '@tanstack/react-query';
import { HapticService } from '../../ui/haptics/haptics.service';
import { prepGuideApi, listsApi } from '../../services/api';
import { readRow, typedWords } from './grocery/amounts';
import { ONE_LIST_KEY, useNeeded } from './grocery/changes';
import { oneListRead, shopWords, useOneList, type OneList } from './grocery/oneList';
import { nameKey } from './grocery/shopGroups';
import { cupboardKey, shopLines } from './grocery/shopPage';
import { groceryItems } from './mealplan/planMeal';

import FadeInView from '../../components/FadeInView';
import { useTheme, ThemeColors } from '../../theme/ThemeProvider';
import { colors as palette, typography, radius, gold, brand, withAlpha } from '../../theme/tokens';
import { PrimaryButton, Screen } from '../../ui';
import {
  StyleCEmpty, StyleCLoadingLines, StyleCMasthead, StyleCMastText, StyleCNotice, StyleCPaper, StyleCSheet, usePullToRefresh, useStyleCScreen,
} from '../../ui/layout/StyleCPage';
import { getLocalWeekStart } from '../../utils/date';
import { amountWords, type LibraryRecipe } from '../../lib/recipeLibrary';
import { given, recipeRead } from '../../lib/recipeRead';
import RecipeRow, { PerServing } from '../../components/recipes/RecipeRow';
import { useComeBack } from '../../hooks/useComeBack';
import { namesWithoutAmount, type PageRecipe } from './recipePage';


// ─── Types ────────────────────────────────────────────────────────────────────
interface AggregatedIngredient {
  name: string;
  quantity: number;
  unit: string;
  recipe_ids: string[];
}

interface PrepGuideData {
  week_start: string;
  recipes: LibraryRecipe[];
  aggregated_ingredients: AggregatedIngredient[];
  prep_day_suggestions: string[];
  // 'saved' = the client's bookmarks; 'suggested' = three of the app's own to cook ahead, others each week (RECIPES-BE);
  // 'plan' = recipes from the client's assigned meal plan; 'library' = recipes the account can see, none
  // from a meal plan. Missing (a backend before NUTR-BE) = unknown: neutral copy, no plan claim either way.
  source?: 'saved' | 'suggested' | 'plan' | 'library';
  // true only when the server filters recipes by week_start; NUTR-BE sends false for both sources.
  week_filter_applied?: boolean;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** The server sends the newest saved recipes, six at most, and not how many there are: these words hold for whoever saved more. */
const lastSaved = (n: number) => (n === 1 ? 'The last recipe you saved.' : `The last ${n} recipes you saved.`);

// ─── Helper ───────────────────────────────────────────────────────────────────
function formatWeekLabel(weekStart: string): string {
  const date = new Date(weekStart + 'T00:00:00');
  const end = new Date(date);
  end.setDate(end.getDate() + 6);
  const fmt = (d: Date) =>
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return `${fmt(date)} – ${fmt(end)}`;
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function PrepGuideScreen() {
  const page = useStyleCScreen();
  const { semanticColors: sc } = useTheme();
  const colors = useMemo(() => ({
    background: sc.bgPrimary, surface: sc.bgPrimary, primary: sc.accent,
    textPrimary: sc.textPrimary, textMuted: sc.textMuted, textSecondary: sc.textMuted,
    textOnPrimary: sc.textOnAccent, border: sc.border, primaryPale: sc.bgPrimary,
  }), [sc]);
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const queryClient = useQueryClient();
  const [weekOffset, setWeekOffset] = useState(0);
  // The confirmation sheet after Add all (ctx#457 prep-added): how many were added, null when closed.
  const [added, setAdded] = useState<number | null>(null);
  const { fontScale } = useWindowDimensions();

  const weekStart = getLocalWeekStart(weekOffset);

  // GROCERY-OFFLINE-KEEP-M (SWEEP-KITCHEN B1's class): a re-read that fails keeps the guide she has; the notice is only
  // for a week with no answer yet (react-query's isLoadingError: an error and no data).
  const { data, isLoading, isLoadingError: failed, refetch, isRefetching } = useQuery({
    queryKey: ['prep-guide', weekStart],
    queryFn: () => prepGuideApi.getWeeklyGuide(weekStart).then((r) => r.data as PrepGuideData),
    staleTime: 5 * 60 * 1000,
  });
  const { pulling, onRefresh } = usePullToRefresh(refetch);
  // As Recipes: an allergy may have been saved on another page or phone while this one stood behind another. A guide that is there stays while it is read.
  useComeBack(navigation, () => { void queryClient.invalidateQueries({ queryKey: ['prep-guide'] }); }, { foreground: true });

  // The server counts a food without an amount ("Salt") as one. The app's own recipes give every food its amount; a person's recipe is
  // asked for its own lines, where it has a food that is only counted.
  const counted = (data?.aggregated_ingredients ?? []).filter((food) => !food.unit);
  const persons = (data?.recipes ?? []).filter((recipe) => !recipe.library_key && counted.some((food) => food.recipe_ids?.includes(recipe.id)));
  const read = useQueries({ queries: persons.map(({ id }) => recipeRead<PageRecipe>(id)) }).map(({ data: answer }) => given(answer));
  const amountOf = ({ name, quantity, unit, recipe_ids: ids = [] }: AggregatedIngredient): string => {
    const without = unit ? [] : persons.flatMap(({ id }, i) => (ids.includes(id) ? [read[i] && namesWithoutAmount(read[i], name)] : []));
    // Not known, or not yet: as many as there are recipes may be no amount at all.
    return without.includes(true) || (without.includes(undefined) && quantity <= ids.length) ? '' : amountWords(quantity, unit);
  };

  const shown = !isLoading && !failed && data && data.recipes.length > 0 ? data : null;
  const fromPlan = data?.source === 'plan';
  const fromLibrary = data?.source === 'library';
  // The week arrows only change anything when the server filters by week; once off the current week
  // the selector stays so the client can always get back.
  const showWeek = data?.week_filter_applied === true || weekOffset !== 0;

  const openRecipe = useCallback((recipeId: string) => navigation.navigate('RecipeDetail', { recipeId }), [navigation]);

  // SHOP-V1-M: the one list takes a recipe as a whole, and only what of it does not stand there already.
  const one = !!useOneList().list;
  const needed = useNeeded(queryClient);
  /** How many foods Add puts on the list, counted as the list counts them: one food once. On the one list, only what does not stand
   *  there for that recipe as still to get, and without what may be at home. The question says it, and the sheet after Add. */
  const newOn = (guide: PrepGuideData): number => {
    const stands = new Set((one && queryClient.getQueryData<OneList | null>(ONE_LIST_KEY)?.items || []).flatMap((item) => (item.recipe_id && !item.is_checked ? [`${item.recipe_id}|${nameKey(item.name)}`] : [])));
    return new Set(guide.aggregated_ingredients.flatMap(({ name: said, quantity, unit, recipe_ids: ids = [] }) => {
      const { name } = readRow({ name: said, quantity, unit });
      const key = nameKey(name);
      const atHome = one && cupboardKey({ typed: false, name }) !== null && !needed.has(key);
      return atHome || (ids.length > 0 && ids.every((id) => stands.has(`${id}|${key}`))) ? [] : [key];
    })).size;
  };
  const addToGroceryMutation = useMutation({
    // GROCERY-PAGE-M: each recipe's own lines, so the grocery list knows which recipe a food is for and can take it off. The list
    // adds one food up itself. A recipe that cannot be read: this page's sums go, as before.
    mutationFn: async (guide: PrepGuideData) => {
      if (one) {
        const asked = newOn(guide);
        const stood = new Set(queryClient.getQueryData<OneList | null>(ONE_LIST_KEY)?.items.map(({ id }) => id));
        const puts = await Promise.allSettled(guide.recipes.map(({ id }) => listsApi.putRecipeOnOneList(id)));
        const counts = puts.flatMap((put) => (put.status === 'fulfilled' ? [put.value.data.added] : []));
        if (counts.length === 0) throw new Error('no recipe went on the list');
        // The server counts lines. The list, read again, says it as its page does: one line for a food, without what may be at home (REFINE-3-4).
        const now = await queryClient.fetchQuery({ ...oneListRead(), staleTime: 0 }).catch(() => null);
        if (now) return shopLines({ ...now, items: now.items.filter(({ id, recipe_id: of }) => guide.recipes.some((recipe) => recipe.id === of) && !stood.has(id)) }, needed).left;
        void queryClient.invalidateQueries({ queryKey: ONE_LIST_KEY });
        return Math.min(counts.reduce((sum, n) => sum + n, 0), asked);
      }
      const answers = await Promise.all(guide.recipes.map(({ id }) => queryClient.fetchQuery(recipeRead<PageRecipe>(id)))).catch(() => []);
      const lines = answers.every(given) ? answers.flatMap((answer) => groceryItems(given(answer) ?? null, null)) : [];
      const rows = lines.length > 0 ? lines : guide.aggregated_ingredients.map((i) => {
        const [quantity, unit, words] = [Math.round(i.quantity * 10) / 10, i.unit || undefined, amountOf(i)];
        // Where the list would say another amount than this page ("0.3 cup" for 1/4 cup, none for one egg), the words go.
        return (typedWords(quantity, unit) ?? '') === words ? { name: i.name, quantity, unit } : { name: i.name, unit: words || undefined };
      });
      await listsApi.bulkAdd('grocery', rows);
      return new Set(rows.map((row) => nameKey(readRow({ ...row, quantity: row.quantity ?? 1 }).name))).size;
    },
    onSuccess: (added) => {
      void HapticService.success();
      // Invalidate grocery list so it's fresh when user navigates to it
      void queryClient.invalidateQueries({ queryKey: ['lists', 'grocery'] });
      setAdded(added);
    },
    onError: () =>
      Alert.alert('Could not add the ingredients', shopWords('Nothing was added to your grocery list. Try again.', one)),
  });

  const handleAddToGrocery = () => {
    if (!data?.aggregated_ingredients.length) return;
    const foods = newOn(data);
    // Nothing new to ask about: the sheet says that it stands there.
    if (foods === 0) { addToGroceryMutation.mutate(data); return; }
    Alert.alert(
      shopWords('Add to Grocery List?', one),
      shopWords(`Add ${plural(foods, 'ingredient')} from these recipes to your grocery list?`, one),
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Add',
          onPress: () => addToGroceryMutation.mutate(data),
        },
      ],
    );
  };

  return (
    <Screen edges={['top']} scroll={false} {...page} testID="grocery-prep-screen">
      {/* FIX-929R3: the masthead scrolls with the recipes (as RecipeDetail), so at 320 pt and 130% text the summary,
          week and prep days never fill the screen above the pinned Add all; what main scrolled scrolls again. */}
      <ScrollView
        testID="list-scroll"
        style={styles.content}
        contentContainerStyle={styles.contentFlow}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            testID="list-refresh"
            refreshing={pulling}
            onRefresh={onRefresh}
            tintColor={sc.textOnAccent}
          />
        }
      >
      <StyleCMasthead title="Prep guide" onBack={() => navigation.goBack()}>
        {shown ? (
          <StyleCMastText>
            {data?.source === 'suggested' ? `${shown.recipes.length} to cook ahead this week.`
              : data?.source === 'saved' ? lastSaved(shown.recipes.length)
              : `${plural(shown.recipes.length, 'recipe')} ${fromPlan ? 'from your meal plan.' : 'available to this account.'}`}
          </StyleCMastText>
        ) : null}
        {shown && data?.source === 'suggested' ? <StyleCMastText kind="muted">Save a recipe and it stands here instead.</StyleCMastText> : null}
        {shown && fromLibrary ? <StyleCMastText kind="muted">None of these come from a meal plan.</StyleCMastText> : null}
        {/* Week selector: only where the week is real (the server filters by it) */}
        {showWeek ? <View style={styles.weekSelector}>
          <TouchableOpacity
            accessibilityRole="button" accessibilityLabel="Previous week"
            style={styles.weekArrow}
            onPress={() => setWeekOffset((o) => o - 1)}
            activeOpacity={0.7}
          >
            <Ionicons name="chevron-back" size={22} color={sc.textOnAccent} />
          </TouchableOpacity>
          <View style={styles.weekLabel}>
            <Text style={styles.weekLabelText}>{formatWeekLabel(weekStart)}</Text>
            {weekOffset === 0 ? (
              <Text style={styles.weekCurrentBadge}>This week</Text>
            ) : null}
          </View>
          <TouchableOpacity
            accessibilityRole="button" accessibilityLabel="Next week"
            style={styles.weekArrow}
            onPress={() => setWeekOffset((o) => o + 1)}
            activeOpacity={0.7}
          >
            <Ionicons name="chevron-forward" size={22} color={sc.textOnAccent} />
          </TouchableOpacity>
        </View> : null}
        {/* Prep day suggestions: only for plan recipes */}
        {shown && fromPlan && shown.prep_day_suggestions.length > 0 ? (
          <>
            <StyleCMastText kind="eyebrow">Suggested prep days</StyleCMastText>
            <View style={styles.prepDayRow}>
              {shown.prep_day_suggestions.map((day) => (
                <View key={day} style={[styles.prepDayBadge, { borderColor: sc.surface.forestBandLine }]}>
                  <Ionicons name="calendar-clear-outline" size={16} color={gold[300]} />
                  <Text style={styles.prepDayText}>{day}</Text>
                </View>
              ))}
            </View>
            <StyleCMastText kind="muted">Choose the prep days that fit your week.</StyleCMastText>
          </>
        ) : null}
      </StyleCMasthead>
      <StyleCPaper scrolls style={styles.contentInner}>
        {isLoading ? (
          <View style={styles.loadingContainer}>
            <Text style={styles.loadingText}>Loading your prep guide…</Text>
            <StyleCLoadingLines lead="tile" />
          </View>
        ) : failed ? (
          // The warm notice and a Try again button (C_error), the same words as before.
          <View style={styles.errorBlock}>
            <StyleCNotice title="Couldn't load prep guide">Pull down to try again.</StyleCNotice>
            <PrimaryButton label="Try again" onPress={() => refetch()} disabled={isRefetching} haptic={false} />
          </View>
        ) : !data || data.recipes.length === 0 ? (
          <StyleCEmpty
            icon="clipboard-outline"
            title="No recipes yet"
            subtitle="Recipes from a meal plan or available to this account appear here."
          />
        ) : (
          <>
            {/* Recipes to prep */}
            <FadeInView delay={60}>
              <View style={styles.section}>
                <View style={styles.titleRow}>
                  <Text style={styles.sectionTitle}>
                    {fromPlan ? 'Recipes to prep' : 'Recipes'} ({data.recipes.length})
                  </Text>
                  <PerServing />
                </View>
                {data.recipes.map((recipe) => (
                  <RecipeRow key={recipe.id} recipe={recipe} servings onPress={openRecipe} />
                ))}
              </View>
            </FadeInView>

            {/* Aggregated ingredients */}
            <FadeInView delay={100}>
              <View style={styles.section}>
                <Text style={styles.sectionTitle}>
                  Ingredients ({data.aggregated_ingredients.length})
                </Text>
                {data.aggregated_ingredients.map((ingredient, i) => {
                  const amount = amountOf(ingredient);
                  // Name, a dotted leader, the amount at the right (ctx#457 prep); no leader to an amount that is not there.
                  return (
                    <View key={i} style={styles.ingredientRow}>
                      <Text style={styles.ingredientName}>{ingredient.name.charAt(0).toUpperCase() + ingredient.name.slice(1)}</Text>
                      {amount ? <><View testID="prep-leader" style={styles.leader} /><Text style={styles.ingredientAmount}>{amount}</Text></> : null}
                    </View>
                  );
                })}
              </View>
            </FadeInView>
          </>
        )}
      </StyleCPaper>
      </ScrollView>
      {/* Add all: one full-width button pinned under the list (ctx#457), the same confirm and words as before. The food of a plan is on the
          one list by itself. */}
      {shown && !(one && fromPlan) ? (
        <View style={styles.foot}>
          <TouchableOpacity
            accessibilityRole="button" accessibilityLabel="Add all ingredients"
            accessibilityState={{ disabled: addToGroceryMutation.isPending || shown.aggregated_ingredients.length === 0, busy: addToGroceryMutation.isPending }}
            style={[styles.addToGroceryBtn, { minHeight: 56 * Math.max(1, fontScale * 0.9) }, (addToGroceryMutation.isPending || shown.aggregated_ingredients.length === 0) && styles.addToGroceryBtnDisabled]}
            onPress={handleAddToGrocery}
            activeOpacity={0.8}
            disabled={addToGroceryMutation.isPending || shown.aggregated_ingredients.length === 0}
          >
            {addToGroceryMutation.isPending ? (
              <ActivityIndicator size="small" color={colors.textOnPrimary} />
            ) : (
              <>
                <Ionicons name="cart-outline" size={20} color={colors.textOnPrimary} />
                <Text style={styles.addToGroceryBtnText}>Add all</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      ) : null}
    <StyleCSheet
      visible={added != null}
      icon="cart-outline"
      title={shopWords('Added to Grocery List', one)}
      body={shopWords(added === 0 ? 'Everything here is on your grocery list.' : `${plural(added ?? 0, 'ingredient')} added to your grocery list.`, one)}
      action="View List"
      onAction={() => { setAdded(null); navigation.navigate('GroceryList'); }}
      link="OK"
      onClose={() => setAdded(null)}
    />
    </Screen>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const makeStyles = (colors: Pick<ThemeColors, 'background' | 'surface' | 'primary' | 'textPrimary' | 'textMuted' | 'textSecondary' | 'textOnPrimary' | 'border' | 'primaryPale'>) =>
  StyleSheet.create({
  // Screen owns the inset top (forest via useStyleCScreen); the masthead and paper scroll together (FIX-929R3).
  // The week selector on the forest masthead (ctx#457 prep-week): light words, the current week in a gold pill.
  weekSelector: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginHorizontal: -10, marginTop: 14 },
  weekArrow: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  weekLabel: { alignItems: 'center', gap: 4 },
  weekLabelText: { ...typography.bodyMd, lineHeight: 19.36, letterSpacing: 0, color: colors.textOnPrimary, fontVariant: ['tabular-nums'] },
  weekCurrentBadge: {
    ...typography.micro, fontSize: 11, letterSpacing: 0.3, color: brand[800], backgroundColor: gold[300],
    paddingHorizontal: 10, paddingVertical: 3, borderRadius: radius.chip, overflow: 'hidden',
  },

  content: { flex: 1 },
  contentFlow: { flexGrow: 1 },
  // ctx#457 .scroll: 22 pt above the content, 24 pt gutters.
  contentInner: { paddingHorizontal: 24, paddingTop: 22, paddingBottom: 24, gap: 26 },

  errorBlock: { gap: 16 },
  loadingContainer: { gap: 6 },
  loadingText: { ...typography.bodySmall, lineHeight: 20.3, color: colors.textMuted },

  section: { gap: 0 },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 16, rowGap: 6 },
  sectionTitle: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 11.5, lineHeight: 14, letterSpacing: 2, color: colors.textMuted, fontVariant: ['tabular-nums'] },

  // Prep day chips on the forest masthead: a light outline (forestBandLine), light words.
  prepDayRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap', marginTop: 10 },
  prepDayBadge: { flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, paddingHorizontal: 14, minHeight: 36, borderRadius: radius.chip },
  prepDayText: { ...typography.bodySmall, fontFamily: 'Inter_500Medium', color: colors.textOnPrimary },

  // 12 under the button, as drawn: the tab bar under it stands clear of the phone's edge by itself.
  foot: { backgroundColor: colors.background, paddingHorizontal: 24, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  addToGroceryBtn: {
    minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    backgroundColor: colors.primary, paddingHorizontal: 16, paddingVertical: 12, borderRadius: radius.card,
  },
  addToGroceryBtnDisabled: { opacity: 0.6 },
  addToGroceryBtnText: { ...typography.h4, fontFamily: 'Inter_600SemiBold', fontWeight: '600', letterSpacing: 0, color: colors.textOnPrimary },

  ingredientRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 12, minHeight: 44 },
  // A dotted leader (ctx#457): a thin box with every border dotted draws as one dotted line on both platforms.
  // REFINE-959: .ing .dots #B9B2A7; stone at 0.9 over the paper is #B8B0A8 (the list fields' underline too).
  leader: { flex: 1, minWidth: 16, height: 1.5, marginBottom: 8, borderWidth: 1, borderStyle: 'dotted', borderColor: withAlpha(palette.stone, 0.9) },
  ingredientName: { ...typography.body, lineHeight: 22.4, letterSpacing: 0, flexShrink: 1, color: colors.textPrimary },
  ingredientAmount: { fontFamily: typography.body.fontFamily, fontSize: 16, letterSpacing: 0, color: colors.textPrimary, fontVariant: ['tabular-nums'], textAlign: 'right' },

  });
