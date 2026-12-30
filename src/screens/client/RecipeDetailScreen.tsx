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
  useWindowDimensions,
} from 'react-native';
import Svg, { Line } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, useRoute, RouteProp, NavigationProp, ParamListBase } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { listsApi, recipesApi } from '../../services/api';
import { recipeAllergenDetail } from '../../lib/recipeAllergens';
import { given, notGivenWords, recipeRead, whyNot, type RecipeAnswer } from '../../lib/recipeRead';
import { useComeBack } from '../../hooks/useComeBack';
import { startOfToday, useToday } from '../../hooks/useToday';

import FadeInView from '../../components/FadeInView';
import HapticPressable from '../../components/HapticPressable';
import LogPlannedMealButton from '../../components/mealplan/LogPlannedMealButton';
import { HapticService } from '../../ui/haptics/haptics.service';
import { useTheme } from '../../theme/ThemeProvider';
import { gold, typography, radius, SemanticTokens } from '../../theme/tokens';
import { PrimaryButton, Screen } from '../../ui';
import { StyleCLoadingLines, StyleCMasthead, StyleCNotice, StyleCPaper, StyleCSheet, useStyleCScreen } from '../../ui/layout/StyleCPage';
import { mealOfHour, mealWord } from './kitchen/kitchen';
import { groceryOf, ingredientRows, ingredientsTitle, numbersOf, pageTime, servingsWords, sourceWords, type IngredientRow, type PageRecipe } from './recipePage';

// ─── The parts of the page ────────────────────────────────────────────────────
const useBigText = () => useWindowDimensions().fontScale > 1.15;

/** One ingredient: the name, a dotted leader and the amount, the note and the grams under them. Large text stands in one column. */
function Ingredient({ row: { name, amount, note, grams } }: { row: IngredientRow }) {
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const big = useBigText();
  if (!amount) return <View style={styles.wholeLine}><Text style={styles.listItemText}>{name}</Text></View>;
  return (
    <View style={styles.ingredientRow} accessible accessibilityLabel={[name, amount, grams, note].filter(Boolean).join(', ')}>
      <View style={big ? styles.leadBig : styles.lead}>
        <Text style={[styles.words, styles.leadName]}>{name}</Text>
        {big ? null : (
          <View style={styles.dots}>
            <Svg width="100%" height={2}><Line x1={1} y1={1} x2="100%" y2={1} stroke={colors.textMuted} strokeWidth={1.5} strokeLinecap="round" strokeDasharray="0.01 3" /></Svg>
          </View>
        )}
        <Text style={[styles.words, !big && styles.leadAmount]}>{big && grams ? `${amount}, ${grams}` : amount}</Text>
      </View>
      {note || (grams && !big) ? (
        <View style={styles.under}>
          <Text style={[styles.small, styles.underNote]}>{note}</Text>
          {grams && !big ? <Text style={styles.small}>{grams}</Text> : null}
        </View>
      ) : null}
    </View>
  );
}

/** The plan meal's request, sheet and words (PlanMealScreen): a second tap adds again only after the sheet is closed. */
function GroceryLink({ recipe }: { recipe: PageRecipe }) {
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
function LogFoot({ recipe }: { recipe: PageRecipe }) {
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [now, setNow] = useState(readNow);
  useComeBack(useNavigation(), () => setNow(readNow()), { foreground: true });
  useToday(); // drawn again when the day turns: "Added to today's snacks." is then yesterday's
  return (
    <View style={styles.foot} testID="recipe-foot">
      <LogPlannedMealButton slot={now.meal}
        meal={{ name: recipe.title, calories: recipe.calories, protein: recipe.protein, carbs: recipe.carbs, fat: recipe.fat }}
        own={{ button: `Add 1 serving to today's ${mealWord(now.meal)}`, link: 'Another meal or amount', source: 'recipe', day: now.day,
          sheet: "Adds one entry to today's food log. The numbers follow the servings; change any that differ." }} />
    </View>
  );
}

/** How long quiet lines may stand for ingredients that the phone has. */
const QUIET_MS = 2000;

const holds = (recipe: PageRecipe | undefined) => recipe && JSON.stringify([recipe.ingredients, recipe.allergens, recipe.allergens_may_contain, recipe.allergens_declared]);
interface Copy { recipe: PageRecipe; at: number }
/**
 * The list says something else of what the recipe holds, and is the newer of the two: by the time of the recipe's last change on the
 * server, as the older one can come last on a slow line; without it, or for a recipe that was not given, by the time of the read.
 */
function isNewer(copy: Copy | undefined, answer: RecipeAnswer<PageRecipe> | undefined, at: number): copy is Copy {
  const own = given(answer);
  if (!copy || !answer || holds(copy.recipe) === holds(own)) return false;
  const [listed, read] = [copy.recipe.updated_at, own?.updated_at];
  return listed && read && listed !== read ? listed > read : copy.at > at;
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
  // Here the numbers push the allergens under the foot, or a few points over it: laid out with the 92 recipes of the library and a bar of three buttons.
  const { width, height, fontScale } = useWindowDimensions();
  const allergensFirst = fontScale >= 1.12 || height < 780 || (width <= 360 && fontScale > 1);

  // Cache-first paint: a recipe opened from the list paints from the list cache (or from Saved), but that cache has no `isSaved`, so it
  // counts as already stale and GET /recipes/:id always runs once to supply the saved state.
  const [copy] = [['recipes'], ['recipes', 'saved']].flatMap((queryKey) => {
    const read = queryClient.getQueryState<PageRecipe[]>(queryKey);
    const own = read?.data?.find((r) => r.id === recipeId);
    return read && own ? [{ recipe: own, at: read.dataUpdatedAt }] : [];
  }).sort((one, other) => other.at - one.at);

  const read = recipeRead<PageRecipe>(recipeId);
  const { data: answer, dataUpdatedAt, isLoading, isError, refetch, isFetching, failureCount } = useQuery({
    ...read,
    enabled: !!recipeId,
    initialData: copy?.recipe,
    initialDataUpdatedAt: 0,
    // What the list has read since then says something else: ask at once.
    staleTime: (query) => (isNewer(copy, query.state.data, query.state.dataUpdatedAt) ? 0 : read.staleTime(query)),
  });
  const data = given(answer);

  // One read as a whole, the newest: what a recipe is said to hold never stands beside the ingredients of another read.
  const recipe = isNewer(copy, answer, dataUpdatedAt) ? copy.recipe : data;
  // An allergy may have been saved on another page or phone while this one was open: the server then hides the recipe.
  useComeBack(navigation, () => { if (recipeId) void refetch(); }, { foreground: true });

  // undefined = the server has not said yet; the bookmark waits for it.
  const [isSaved, setIsSaved] = useState<boolean | undefined>(data?.isSaved);
  const savedPending = isSaved === undefined && isFetching;
  // The copy has no parts of the ingredients. Quiet lines stand for the first answer, or each row would change its shape before one's
  // eyes: two seconds at most, or until a try has failed. Then the whole lines of the copy, and no quiet line again while the page stands.
  const [waited, setWaited] = useState(false);
  const failed = failureCount > 0 || isError;
  useEffect(() => {
    if (failed) setWaited(true);
    const timer = setTimeout(() => setWaited(true), QUIET_MS);
    return () => clearTimeout(timer);
  }, [failed]);
  const [saving, setSaving] = useState(false);

  // Keep local saved-state in sync if the underlying record refreshes.
  useEffect(() => {
    if (data?.isSaved !== undefined) setIsSaved(data.isSaved);
  }, [data?.isSaved]);

  const handleToggleSave = useCallback(async () => {
    if (saving || !recipe) return;
    setSaving(true);
    try {
      const next = !isSaved;
      await (next ? recipesApi.save(recipe.id) : recipesApi.unsave(recipe.id));
      setIsSaved(next);
      // Reopening this recipe and the Saved filter both show the new state.
      // The bookmark alone is new: the rest is as old as it was, and is read again where it was to be.
      queryClient.setQueryData<PageRecipe>(['recipe', recipe.id], (old) => (old ? { ...old, isSaved: next } : old), { updatedAt: queryClient.getQueryState(['recipe', recipe.id])?.dataUpdatedAt });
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

  // A recipe that is gone, or now lists an allergen saved on the profile, wins over any older copy (recipeRead). A read that fails
  // keeps the copy on screen.
  if (!recipe) {
    const why = whyNot(answer) ?? (recipeId && isError ? undefined : 'gone');
    return (
      <Screen edges={['top']} scroll={false} {...page}>
        <StyleCMasthead onBack={() => navigation.goBack()} backLabel="Go back" />
        <StyleCPaper style={styles.errorContainer}>
        <StyleCNotice>
          {notGivenWords(why)}
        </StyleCNotice>
        {!why && (
          <PrimaryButton label="Try again" accessibilityLabel="Retry recipe" onPress={() => void refetch()} haptic={false} />
        )}
        <TouchableOpacity onPress={() => navigation.goBack()} accessibilityRole="button">
          <Text style={styles.errorLink}>Go back</Text>
        </TouchableOpacity>
        </StyleCPaper>
      </Screen>
    );
  }

  const metas = ([['time-outline', pageTime(recipe)], ['restaurant-outline', servingsWords(recipe.servings)]] as const).filter(([, words]) => words);
  const numbers = numbersOf(recipe);
  const partsComing = !waited && savedPending && !!recipe.library_key && !recipe.ingredient_lines;
  const source = sourceWords(recipe);
  // Only what the recipe itself declares, never guessed from the text. Drawn after the numbers; with larger
  // text and on a short phone they come first on the paper (allergensFirst).
  const allergens = (
    <FadeInView duration={250}>
      <View style={[styles.section, styles.allergens]}>
        <Text style={styles.sectionTitle} accessibilityRole="header">ALLERGENS</Text>
        <Text style={styles.listItemText}>{recipeAllergenDetail(recipe)}</Text>
        <Text style={styles.recipeDesc}>Brands differ. Read the labels before you cook.</Text>
      </View>
    </FadeInView>
  );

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
      {allergensFirst ? allergens : null}
      <FadeInView duration={250}>
        <View style={styles.section}>
          {recipe.image_url ? <Image source={{ uri: recipe.image_url }} style={styles.heroImage} resizeMode="cover" accessibilityIgnoresInvertColors /> : null}
          {recipe.description ? (
            <Text style={styles.recipeDesc}>{recipe.description}</Text>
          ) : null}

          {metas.length > 0 ? (
            <View style={styles.metaRow}>
              {metas.map(([icon, words]) => (
                <View key={icon} style={styles.metaItem}>
                  <Ionicons name={icon} size={16} color={colors.textMuted} />
                  <Text style={styles.metaText}>{words}</Text>
                </View>
              ))}
            </View>
          ) : null}
          {numbers.length > 0 ? (
            <>
              <Text style={[styles.sectionTitle, styles.perServing]} accessibilityRole="header">PER SERVING</Text>
              <View style={styles.numbers} testID="recipe-numbers">
                {numbers.map(([value, label]) => (
                  <View key={label} accessible accessibilityLabel={`${value} ${label}`}>
                    <Text style={styles.number}>{value}</Text>
                    <Text style={styles.small}>{label}</Text>
                  </View>
                ))}
              </View>
            </>
          ) : null}
          <View style={styles.rule} />
        </View>
      </FadeInView>

      {allergensFirst ? null : allergens}

      {/* Ingredients */}
      <FadeInView duration={250}>
        <View style={styles.section}>
          <Text style={styles.sectionTitle} accessibilityRole="header">{ingredientsTitle(recipe)}</Text>
          {partsComing ? <StyleCLoadingLines rows={recipe.ingredients.length} label="Loading ingredients" /> : (
            <>
              <View>{ingredientRows(recipe).map((row, i) => <Ingredient key={i} row={row} />)}</View>
              <GroceryLink recipe={recipe} />
            </>
          )}
        </View>
      </FadeInView>

      {/* Instructions */}
      <FadeInView duration={250}>
        <View style={[styles.section, styles.lastSection]}>
          <Text style={styles.sectionTitle} accessibilityRole="header">METHOD</Text>
          {recipe.instructions.map((step, i) => (
            <View key={i} style={styles.stepItem}>
              <View style={styles.stepNumber}>
                <Text style={[styles.stepNumberText, styles.stepLining]}>{i + 1}</Text>
              </View>
              <Text style={styles.stepText}>{step}</Text>
            </View>
          ))}
          {source ? <Text style={styles.source}>{source}</Text> : null}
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
    paddingTop: 20,
    gap: 8,
  },
  lastSection: { paddingBottom: 24 },
  allergens: { gap: 2 },

  recipeDesc: { ...typography.bodySmall, color: colors.textMuted },

  metaRow: { flexDirection: 'row', gap: 16, flexWrap: 'wrap', marginTop: 2 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  metaText: { ...typography.bodySmall, color: colors.textMuted, fontVariant: ['tabular-nums'] },

  sectionTitle: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 14, color: colors.textMuted },

  // Sheet 44, frame 4: the numbers in one row over a hairline; with large text or on a narrow phone they take the next line.
  numbers: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', columnGap: 16, rowGap: 8 },
  perServing: { marginTop: 8 },
  number: { ...typography.h2, fontSize: 26, letterSpacing: 0, color: colors.textPrimary, fontVariant: ['lining-nums'] },
  small: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: colors.textMuted },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginTop: 6 },

  wholeLine: { paddingVertical: 12, minHeight: 44, justifyContent: 'center', borderBottomWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  ingredientRow: { paddingVertical: 6 },
  lead: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  leadBig: { gap: 2 },
  words: { ...typography.body, lineHeight: 22, color: colors.textPrimary, fontVariant: ['tabular-nums'] },
  leadName: { flexShrink: 1 },
  dots: { flex: 1, minWidth: 16, height: 2, marginTop: 14 },
  leadAmount: { flexShrink: 0, maxWidth: '50%', textAlign: 'right' },
  under: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  underNote: { flexShrink: 1 },
  groceryLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { ...typography.bodyMd, color: colors.accentText, textDecorationLine: 'underline' },
  source: { ...typography.bodySmall, fontSize: 13, lineHeight: 19, color: colors.textMuted, marginTop: 10 },
  // 12 under the link, as drawn: the tab bar under it stands clear of the phone's edge by itself.
  foot: { backgroundColor: colors.bgPrimary, paddingHorizontal: 24, paddingVertical: 12, borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border },
  listItemText: { ...typography.body, flex: 1, color: colors.textPrimary },

  stepItem: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  stepNumber: {
    minWidth: 18,
    flexShrink: 0,
  },
  // Serif numerals in gold, as C_recipe draws them: gold 800 is 7.48:1 on the white paper (gold 700
  // would be 4.94:1).
  stepNumberText: { ...typography.h3, color: gold[800] },
  stepLining: { fontSize: 24, lineHeight: 26, fontVariant: ['lining-nums'] },
  stepText: { ...typography.body, flex: 1, color: colors.textPrimary },

  // Try again 16 pt under the notice, as drawn (ctx#457 shopping-error) and as the other four kitchen screens.
  errorContainer: { padding: 24, gap: 16 },
  errorLink: { ...typography.bodyMd, minHeight: 44, paddingVertical: 10, color: colors.accent, textAlign: 'center', textDecorationLine: 'underline' },

  });
