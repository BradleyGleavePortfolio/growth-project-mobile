import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ActivityIndicator,
  Image,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp, NavigationProp, ParamListBase } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listsApi, recipesApi } from '../../services/api';
import { errorStatus } from '../../types/common';
import { RecipeAllergenFields, isHiddenForAllergens, recipeAllergenDetail } from '../../lib/recipeAllergens';
import { useComeBack } from '../../hooks/useComeBack';
import { startOfToday, useToday } from '../../hooks/useToday';

import FadeInView from '../../components/FadeInView';
import HapticPressable from '../../components/HapticPressable';
import LogPlannedMealButton from '../../components/mealplan/LogPlannedMealButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useTheme } from '../../theme/ThemeProvider';
import { gold, typography, radius, SemanticTokens } from '../../theme/tokens';
import { PrimaryButton, Screen } from '../../ui';
import { StyleCLoadingLines, StyleCMasthead, StyleCNotice, StyleCPaper, StyleCSheet, useBottomInset, useStyleCScreen } from '../../ui/layout/StyleCPage';
import { mealOfHour, mealWord } from './kitchen/kitchen';
import { groceryOf } from './recipePage';

// ─── Types ────────────────────────────────────────────────────────────────────
interface Recipe extends RecipeAllergenFields {
  id: string;
  title: string;
  description?: string;
  prep_time_min: number;
  cook_time_min: number;
  servings: number;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  ingredients: string[];
  /** The server's parts of each line (GET /recipes/:id); an older server and the list's copy send none. */
  ingredient_lines?: unknown;
  instructions: string[];
  tags: string[];
  image_url?: string;
  isSaved?: boolean;
}

// ─── Sub-components ───────────────────────────────────────────────────────────
function MacroCard({ label, value, unit }: {
  label: string; value: number; unit: string;
}) {
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  if (!Number.isFinite(value)) return null;
  return (
    <View style={styles.macroCard}>
      <Text style={styles.macroValue}>{Math.round(value).toLocaleString('en-US')} {unit}</Text>
      <Text style={styles.macroLabel}>{label}</Text>
    </View>
  );
}

/** The plan meal's request, sheet and words (PlanMealScreen): a second tap adds again only after the sheet is closed. */
function GroceryLink({ recipe }: { recipe: Recipe }) {
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const queryClient = useQueryClient();
  const [sending, setSending] = useState(false);
  const [added, setAdded] = useState<number | null>(null);
  // Set at the tap itself: more taps can come before the page is drawn again.
  const shut = useRef(false);
  const items = groceryOf(recipe);
  if (items.length === 0) return null;
  const add = async () => {
    if (shut.current) return;
    shut.current = true;
    setSending(true);
    try {
      const res = await listsApi.bulkAdd('grocery', items);
      void HapticService.success();
      void queryClient.invalidateQueries({ queryKey: ['lists', 'grocery'] });
      setAdded(res.data?.added ?? items.length);
    } catch {
      shut.current = false;
      Alert.alert('Could not add the ingredients', 'Nothing was added to your grocery list. Try again.');
    } finally {
      setSending(false);
    }
  };
  const close = () => {
    shut.current = false;
    setAdded(null);
  };
  return (
    <>
      <HapticPressable intent="light" disableAnimation onPress={add} disabled={sending} accessibilityRole="button" accessibilityLabel="Add ingredients to grocery list"
        accessibilityState={{ disabled: sending, busy: sending }} style={styles.groceryLink}>
        <Text style={styles.linkText}>Add ingredients to grocery list</Text>
      </HapticPressable>
      <StyleCSheet visible={added !== null} icon="cart-outline" title="Added to Grocery List"
        body={`${added === 1 ? '1 ingredient' : `${added ?? 0} ingredients`} added to your grocery list.`} action="View List"
        onAction={() => { close(); navigation.navigate('GroceryList'); }} link="OK" onClose={close} />
    </>
  );
}

const readNow = () => ({ meal: mealOfHour(new Date().getHours() * 60 + new Date().getMinutes()), day: String(startOfToday().getTime()) });

/** The foot: one serving to the meal of now, read when the page opens and each time it comes back into view. */
function LogFoot({ recipe }: { recipe: Recipe }) {
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const bottom = useBottomInset();
  const [now, setNow] = useState(readNow);
  useComeBack(useNavigation(), () => setNow(readNow()), { foreground: true });
  useToday(); // drawn again when the day turns: "Added to today's snacks." is then yesterday's
  return (
    <View style={[styles.foot, { paddingBottom: bottom + 12 }]} testID="recipe-foot">
      <LogPlannedMealButton slot={now.meal}
        meal={{ name: recipe.title, calories: recipe.calories, protein: recipe.protein, carbs: recipe.carbs, fat: recipe.fat }}
        own={{ button: `Add 1 serving to today's ${mealWord(now.meal)}`, link: 'Another meal or amount', source: 'recipe', day: now.day,
          sheet: "Adds one entry to today's food log. The numbers follow the servings; change any that differ." }} />
    </View>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
export default function RecipeDetailScreen() {
  const page = useStyleCScreen();
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const route = useRoute<RouteProp<{ RecipeDetail: { recipeId: string } }, 'RecipeDetail'>>();
  const recipeId = route.params?.recipeId;
  const queryClient = useQueryClient();

  // Cache-first paint: a recipe opened from the list paints from the list
  // cache, but that cache has no `isSaved`, so it counts as already stale and
  // GET /recipes/:id always runs once to supply the saved state.
  const initialFromCache = (() => {
    const list = queryClient.getQueryData<Recipe[]>(['recipes']);
    return list?.find((r) => r.id === recipeId);
  })();

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery<Recipe>({
    queryKey: ['recipe', recipeId],
    queryFn: () => recipesApi.getById(recipeId).then((r) => r.data as Recipe),
    enabled: !!recipeId,
    initialData: initialFromCache,
    initialDataUpdatedAt: 0,
    staleTime: 5 * 60 * 1000,
  });

  const recipe = data;
  // An allergy may have been saved on another page or phone while this one was open: the server then hides the recipe.
  useComeBack(navigation, () => { if (recipeId) void refetch(); }, { foreground: true });

  // undefined = the server has not said yet; the bookmark waits for it.
  const [isSaved, setIsSaved] = useState<boolean | undefined>(recipe?.isSaved);
  const savedPending = isSaved === undefined && isFetching;
  const [saving, setSaving] = useState(false);

  // Keep local saved-state in sync if the underlying record refreshes.
  useEffect(() => {
    if (recipe?.isSaved !== undefined) setIsSaved(recipe.isSaved);
  }, [recipe?.isSaved]);

  const totalTime = Number.isFinite(recipe?.prep_time_min) && Number.isFinite(recipe?.cook_time_min)
    ? (recipe?.prep_time_min ?? 0) + (recipe?.cook_time_min ?? 0) : null;

  const handleToggleSave = useCallback(async () => {
    if (saving || !recipe) return;
    setSaving(true);
    try {
      const next = !isSaved;
      await (next ? recipesApi.save(recipe.id) : recipesApi.unsave(recipe.id));
      setIsSaved(next);
      // Reopening this recipe and the Saved filter both show the new state.
      queryClient.setQueryData<Recipe>(['recipe', recipe.id], (old) => (old ? { ...old, isSaved: next } : old));
      void queryClient.invalidateQueries({ queryKey: ['recipes', 'saved'] });
      void queryClient.invalidateQueries({ queryKey: ['prep-guide'] }); // it stands on what is saved
    } catch {
      Alert.alert('Could not update saved recipe', 'The saved-recipe change could not be confirmed. Check your connection and tap the bookmark again.');
    } finally {
      setSaving(false);
    }
  }, [isSaved, saving, recipe, queryClient]);

  if (isLoading && !recipe) {
    return <Screen edges={['top']} scroll={false} {...page}><StyleCMasthead loading onBack={() => navigation.goBack()} backLabel="Go back" /><StyleCPaper style={styles.errorContainer}><StyleCLoadingLines rows={6} label="Loading" /></StyleCPaper></Screen>;
  }

  // A 404 wins over a cached copy (list cache or an earlier open): the recipe is
  // gone, or now declares an allergen saved on the profile. Other failures keep
  // the cached copy on screen.
  const gone = isError && errorStatus(error) === 404;
  if (!recipe || gone) {
    const unavailable = !recipeId || gone || !isError;
    return (
      <Screen edges={['top']} scroll={false} {...page}>
        <StyleCMasthead onBack={() => navigation.goBack()} backLabel="Go back" />
        <StyleCPaper style={styles.errorContainer}>
        <StyleCNotice>
          {isHiddenForAllergens(error)
            ? 'This recipe is hidden because it lists an allergen saved on your profile.'
            : unavailable
            ? 'This recipe is no longer available.'
            : 'Could not load this recipe. Check your connection and try again.'}
        </StyleCNotice>
        {!unavailable && (
          <PrimaryButton label="Try again" accessibilityLabel="Retry recipe" onPress={() => void refetch()} haptic={false} />
        )}
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={styles.errorLink}>Go back</Text>
        </TouchableOpacity>
        </StyleCPaper>
      </Screen>
    );
  }

  return (
    <Screen edges={['top']} scroll={false} {...page}>
    <ScrollView testID="recipe-page" style={styles.page} contentContainerStyle={styles.content}>
      {/* C_recipe: back, save and the title on the masthead; the recipe on the paper. */}
      <StyleCMasthead compact title={recipe.title} onBack={() => navigation.goBack()} backLabel="Go back" trailing={
        <TouchableOpacity
          style={styles.saveBtn}
          onPress={handleToggleSave}
          activeOpacity={0.8}
          disabled={saving || savedPending}
          accessibilityRole="button"
          accessibilityLabel={savedPending ? 'Checking saved recipes' : isSaved ? 'Remove from saved recipes' : 'Save recipe'}
          accessibilityState={{ selected: isSaved === true, busy: saving || savedPending, disabled: saving || savedPending }}
        >
          {saving || savedPending ? (
            <ActivityIndicator size="small" color={colors.textOnAccent} />
          ) : (
            <Ionicons
              name={isSaved ? 'checkmark-outline' : 'bookmark-outline'}
              size={24}
              color={colors.textOnAccent}
            />
          )}
        </TouchableOpacity>} />

      <StyleCPaper scrolls>
      <FadeInView duration={250}>
        <View style={styles.section}>
          {recipe.image_url ? <Image source={{ uri: recipe.image_url }} style={styles.heroImage} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
          {recipe.description ? (
            <Text style={styles.recipeDesc}>{recipe.description}</Text>
          ) : null}

          <View style={styles.metaRow}>
            {totalTime !== null && <View style={styles.metaItem}>
              <Ionicons name="time-outline" size={16} color={colors.textMuted} />
              <Text style={styles.metaText}>{totalTime} min total</Text>
            </View>}
            {Number.isFinite(recipe.servings) && <View style={styles.metaItem}>
              <Ionicons name="restaurant-outline" size={16} color={colors.textMuted} />
              <Text style={styles.metaText}>{recipe.servings} servings</Text>
            </View>}
            {recipe.prep_time_min > 0 && (
              <View style={styles.metaItem}>
                <Ionicons name="cut-outline" size={16} color={colors.textMuted} />
                <Text style={styles.metaText}>{recipe.prep_time_min} min prep</Text>
              </View>
            )}
          </View>

          {/* Tags */}
          {recipe.tags.length > 0 ? (
            <View style={styles.tagsRow}>
              {recipe.tags.map((tag) => (
                <View key={tag} style={styles.tag}>
                  <Text style={styles.tagText}>{tag}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </View>
      </FadeInView>

      {/* Macro breakdown */}
      <FadeInView duration={250}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>PER SERVING</Text>
          <View style={styles.macroGrid}>
            <MacroCard label="Calories" value={recipe.calories} unit="kcal" />
            <MacroCard label="Protein" value={recipe.protein} unit="g" />
            <MacroCard label="Carbs" value={recipe.carbs} unit="g" />
            <MacroCard label="Fat" value={recipe.fat} unit="g" />
          </View>
        </View>
      </FadeInView>

      {/* Allergens: only what the recipe itself declares, never guessed from the text */}
      <FadeInView duration={250}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>ALLERGENS</Text>
          <Text style={styles.listItemText}>{recipeAllergenDetail(recipe)}</Text>
          <Text style={styles.recipeDesc}>Brands differ. Read the labels before you cook.</Text>
        </View>
      </FadeInView>

      {/* Ingredients */}
      <FadeInView duration={250}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>INGREDIENTS</Text>
          {/* A hairline row per ingredient (C_recipe), not a bullet; the rows sit flush, without the section gap. */}
          <View>
            {recipe.ingredients.map((ingredient, i) => (
              <View key={i} style={styles.ingredientRow}>
                <Text style={styles.listItemText}>{ingredient}</Text>
              </View>
            ))}
          </View>
          <GroceryLink recipe={recipe} />
        </View>
      </FadeInView>

      {/* Instructions */}
      <FadeInView duration={250}>
        <View style={[styles.section, styles.lastSection]}>
          <Text style={styles.sectionTitle}>METHOD</Text>
          {recipe.instructions.map((step, i) => (
            <View key={i} style={styles.stepItem}>
              <View style={styles.stepNumber}>
                <Text style={styles.stepNumberText}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
        </View>
      </FadeInView>
      </StyleCPaper>
    </ScrollView>
    <LogFoot recipe={recipe} />
    </Screen>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const makeStyles = (colors: SemanticTokens) =>
  StyleSheet.create({
  // Screen owns the inset top (forest via useStyleCScreen); the masthead scrolls with the recipe.
  page: { flex: 1, backgroundColor: colors.surface.forestBand },
  content: { flexGrow: 1, backgroundColor: colors.surface.forestBand, paddingBottom: 0 },
  heroImage: {
    width: '100%',
    height: 200,
    borderRadius: radius.card,
  },
  saveBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    // Light ring on the masthead (a forest fill would vanish on the forest).
    borderWidth: 1,
    borderColor: colors.textOnMastheadMuted,
    borderRadius: radius.button,
  },

  section: {
    marginHorizontal: 24,
    paddingVertical: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 10,
  },
  lastSection: { borderBottomWidth: 0, paddingBottom: 60 },

  recipeDesc: { ...typography.bodySmall, color: colors.textMuted },

  metaRow: { flexDirection: 'row', gap: 16, flexWrap: 'wrap', marginTop: 2 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { ...typography.bodySmall, color: colors.textMuted, fontVariant: ['tabular-nums'] },

  tagsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tag: {
    backgroundColor: colors.bgPrimary,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radius.chip,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tagText: { ...typography.bodySmall, color: colors.textMuted },

  sectionTitle: { ...typography.eyebrow, color: colors.textMuted },

  macroGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 4 },
  macroCard: {
    flex: 1,
    minWidth: '40%',
    paddingVertical: 12,
    gap: 2,
  },
  macroValue: { ...typography.h2, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  macroLabel: { ...typography.bodySmall, color: colors.textMuted },

  ingredientRow: { paddingVertical: 12, minHeight: 44, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  groceryLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { ...typography.bodyMd, color: colors.accentText, textDecorationLine: 'underline' },
  foot: { backgroundColor: colors.bgPrimary, paddingHorizontal: 24, paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  listItemText: { ...typography.body, flex: 1, color: colors.textPrimary },

  stepItem: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  stepNumber: {
    width: 28,
    height: 28,
    borderRadius: radius.chip,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: 1,
  },
  // Serif numerals in gold, as C_recipe draws them: gold 800 is 7.48:1 on the white paper (gold 700
  // would be 4.94:1).
  stepNumberText: { ...typography.h3, color: gold[800] },
  stepText: { ...typography.body, flex: 1, color: colors.textPrimary },

  // Try again 16 pt under the notice, as drawn (ctx#457 shopping-error) and as the other four kitchen screens.
  errorContainer: { padding: 24, gap: 16 },
  errorLink: { ...typography.bodyMd, minHeight: 44, paddingVertical: 10, color: colors.accent, textAlign: 'center', textDecorationLine: 'underline' },

  });
