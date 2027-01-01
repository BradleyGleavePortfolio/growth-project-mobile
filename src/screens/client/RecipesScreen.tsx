import React, { useState, useCallback, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
  FlatList,
  ListRenderItem,
  useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, NavigationProp, ParamListBase } from '@react-navigation/native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api, { recipesApi, profileApi } from '../../services/api';
import { listWords, refreshRecipeReads, useRecipeAllergenGuide } from '../../lib/recipeAllergens';
import {
  ALL, CHIPS, SAVED, dayOfYear, dietOf, dietWords, foodAnswered, forDiet, holdsLibrary, recipeRow, recipeRows, withChip, withoutListed, withWords,
  type LibraryRecipe, type RecipeListRow,
} from '../../lib/recipeLibrary';

import AllergySafetyPrompt from '../../components/AllergySafetyPrompt';
import RecipeRow, { PerServing } from '../../components/recipes/RecipeRow';
import { useTheme } from '../../theme/ThemeProvider';
import { typography, radius, SemanticTokens } from '../../theme/tokens';
import { PrimaryButton, Screen } from '../../ui';
import { StyleCEmpty, StyleCLoadingLines, StyleCMasthead, StyleCNotice, StyleCPaper, usePullToRefresh, useStyleCScreen } from '../../ui/layout/StyleCPage';
import { useComeBack } from '../../hooks/useComeBack';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { applyRestrictionPicks, restrictionNames } from '../../lib/foodRestrictions';
import { readServerProfile } from '../../lib/profileOnboarding';
import { patchUserCache, readUserCache, readUserCacheSync } from '../../lib/userCache';
import { track } from '../../lib/analytics';
import { firstNameOrNull } from '../../utils/userName';
import { fromCoach, mealOfHour } from './kitchen/kitchen';

const ALLERGY_PROMPT_FLAG = 'allergy_prompt_shown';

/** The meal of this hour and the day of the year: what "For dinner" and its five are read from. */
const readNow = () => {
  const now = new Date();
  return { meal: mealOfHour(now.getHours() * 60 + now.getMinutes()), day: dayOfYear(now) };
};

/** A quiet line over the list that is one button, its link words underlined. */
function LineButton({ words, link, after = '', onPress }: { words: string; link: string; after?: string; onPress: () => void }) {
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  return (
    <TouchableOpacity style={styles.lineButton} onPress={onPress} activeOpacity={0.7}
      accessibilityRole="button" accessibilityLabel={`${words} ${link}${after}`}>
      <Text style={styles.lineText}>{words} <Text style={styles.lineLink}>{link}</Text>{after}</Text>
    </TouchableOpacity>
  );
}

// ─── Main Screen ──────────────────────────────────────────────────────────────
/** `tabs`: the switch to the shopping list (ShopTabs.tsx), where the server has one. */
export default function RecipesScreen({ tabs }: { tabs?: React.ReactNode }) {
  const page = useStyleCScreen();
  const { semanticColors: colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const queryClient = useQueryClient();
  const currentUser = useCurrentUser();
  // Whether the server hides shared recipes by saved allergens, and which ones.
  const allergenGuide = useRecipeAllergenGuide();
  const [search, setSearch] = useState('');
  const [chip, setChip] = useState(ALL);
  // "Show all": the diet is let go while this page is open, and is not saved.
  const [everything, setEverything] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [now, setNow] = useState(readNow);
  // Back from a recipe, another tab or another app: the hour is read again, and so is what the page shows (an allergy
  // may have been saved on another phone). A list that is there stays while it is read and when the read fails.
  useComeBack(navigation, () => {
    setNow(readNow());
    void queryClient.invalidateQueries({ queryKey: ['recipes'] });
  }, { foreground: true });
  // Safety prompt: shown once by itself when a lean-onboarded user opens Recipes
  // without an answer on their profile, under any of the names it is kept in
  // (foodAnswered). After that the line over the list opens it.
  const [allergyPromptVisible, setAllergyPromptVisible] = useState(false);
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const shown = await AsyncStorage.getItem(ALLERGY_PROMPT_FLAG);
        if (shown === 'true') return;
        const leanDone = await AsyncStorage.getItem('lean_onboarding_done');
        if (leanDone !== 'true') return;
        if (!currentUser || foodAnswered(currentUser.profile)) return;
        if (cancelled) return;
        setAllergyPromptVisible(true);
        track('allergy_prompt_shown', { surface: 'recipes_first_open' });
      } catch {
        // Best-effort; never block the screen.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id]);

  const dismissAllergyPromptForever = useCallback(async () => {
    try {
      await AsyncStorage.setItem(ALLERGY_PROMPT_FLAG, 'true');
    } catch {
      // Best-effort.
    }
  }, []);

  const handleAllergySubmit = useCallback(
    async (picked: string[]) => {
      // PROFILE-SAVE-M: a late answer writes and counts nothing once this phone holds another account, or none.
      const who = readUserCacheSync() ?? (await readUserCache());
      const held = () => {
        const now = readUserCacheSync();
        return who !== null && now !== null && now.id === who.id;
      };
      setSaveFailed(false);
      try {
        // The choices go on top of what the server holds, as on Edit profile: this phone may not know an answer of sign-up or of
        // another phone. None takes out no answer the sheet has not shown. Without that read nothing is sent.
        const row = await readServerProfile(who?.id);
        if (!held()) return;
        if (!row) throw new Error('saved restrictions unknown');
        const saved = row.dietary_restrictions ?? [];
        const others = restrictionNames(saved).some((name) => name !== 'None');
        const restrictions = applyRestrictionPicks(saved, [], others ? picked.filter((word) => word !== 'None') : picked);
        await profileApi.update({ diet_restrictions: restrictions });
        if (!held()) return;
        // Read the library again: recipes declaring a newly saved allergen leave it.
        refreshRecipeReads(queryClient);
        // Save the answer in the user cache that useCurrentUser reads, so Edit Profile shows it
        // and its next save keeps it (B-569-SOL-M-131-1).
        try {
          await patchUserCache({ profile: { diet_restrictions: restrictions } });
        } catch {
          // Cache refresh is best-effort.
        }
        if (!held()) return;
        track('allergy_prompt_answered');
      } catch {
        // Not saved — still mark prompt seen so we don't loop; the page
        // says so, and its line opens the sheet again. Not an alert: on iPhone one
        // over the sheet goes with the sheet.
        if (held()) setSaveFailed(true);
      }
      if (!held()) return;
      await dismissAllergyPromptForever();
    },
    [dismissAllergyPromptForever, queryClient],
  );

  const handleAllergyLater = useCallback(async () => {
    setSaveFailed(false);
    track('allergy_prompt_deferred');
    await dismissAllergyPromptForever();
  }, [dismissAllergyPromptForever]);

  const showingSaved = chip === SAVED;
  const low = useWindowDimensions().height < 700;
  const listQuery = useQuery({
    queryKey: ['recipes'],
    queryFn: () => recipesApi.list().then((r) => r.data as LibraryRecipe[]),
    staleTime: 5 * 60 * 1000,
  });
  const savedQuery = useQuery({
    queryKey: ['recipes', 'saved'],
    queryFn: () => recipesApi.listSaved().then((r) => r.data as LibraryRecipe[]),
    enabled: showingSaved,
    staleTime: 5 * 60 * 1000,
  });
  const { data, isLoading, isError, refetch, isRefetching } = showingSaved ? savedQuery : listQuery;
  const { pulling, onRefresh } = usePullToRefresh(refetch);
  const coachId = currentUser?.coach_id;
  // The Kitchen's own read of the coach's name (KitchenScreen.tsx).
  const coach = useQuery({
    queryKey: ['clients', 'me', 'coach'],
    queryFn: () => api.get<{ name?: string }>('/v1/clients/me/coach').then((r) => r.data),
    staleTime: 5 * 60 * 1000,
    enabled: !!coachId,
  });
  const coachHeading = fromCoach(firstNameOrNull(coach.data?.name));

  const profile = currentUser?.profile;
  const me = currentUser?.id;
  const hidden = allergenGuide.hiddenNames.join('|');
  const searching = search.trim() !== '';
  const { all, diet, nothingFits, rows } = useMemo(() => {
    // The line over the list and the list are two reads, and a list that is there stays: what the line names is left out here too.
    const read = withoutListed(Array.isArray(data) ? data : [], hidden ? hidden.split('|') : [], me);
    const own = dietOf(profile);
    // A saved recipe was chosen by the client; and an older server sends none of the app's: no diet narrows, no line says so.
    const words = !showingSaved && holdsLibrary(read) ? dietWords(own) : null;
    const asked = withWords(withChip(read, chip), search);
    const fit = words && !everything ? forDiet(asked, own) : asked;
    return {
      all: read,
      diet: words,
      nothingFits: fit.length === 0 && asked.length > 0,
      rows: chip === ALL && !searching ? recipeRows(fit, { coachId, coachHeading, meal: now.meal, day: now.day }) : fit.map(recipeRow),
    };
  }, [data, hidden, me, profile, showingSaved, chip, search, searching, everything, coachId, coachHeading, now.meal, now.day]);

  // The library is not loaded yet: no other word and no other chip would find more, and the page does not say so.
  const noneYet = !showingSaved && Array.isArray(data) && data.length === 0;

  // A new chip or search starts at the top.
  const list = useRef<FlatList<RecipeListRow<LibraryRecipe>>>(null);
  useEffect(() => { list.current?.scrollToOffset({ offset: 0, animated: false }); }, [chip, search]);

  // Pass only the serializable id — the detail screen fetches the full record via React Query (cache hit on the list
  // query is reused).
  const openRecipe = useCallback((recipeId: string) => navigation.navigate('RecipeDetail', { recipeId }), [navigation]);
  const renderItem = useCallback<ListRenderItem<RecipeListRow<LibraryRecipe>>>(
    ({ item, index }) => ('recipe' in item
      ? <RecipeRow recipe={item.recipe} onPress={openRecipe} />
      : (
        <View style={styles.headingRow}>
          <Text accessibilityRole="header" style={styles.heading}>{item.heading}</Text>
          {index === 0 ? <PerServing /> : null}
        </View>
      )),
    [openRecipe, styles],
  );

  return (
    <Screen edges={['top']} scroll={false} {...page}>
      <StyleCMasthead title="Recipes" onBack={() => navigation.goBack()} backLabel="Go back">{tabs}</StyleCMasthead>
      <StyleCPaper style={styles.bare}>

      {/* Search */}
      <View style={styles.searchRow}>
        <Ionicons name="search-outline" size={18} color={colors.textMuted} style={styles.searchIcon} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search recipes"
          accessibilityLabel="Search recipes"
          placeholderTextColor={colors.textMuted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
        {search !== '' ? (
          <TouchableOpacity style={styles.clear} onPress={() => setSearch('')} accessibilityRole="button" accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={20} color={colors.textMuted} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Chips */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.chipRow}
        contentContainerStyle={styles.chipContent}
        keyboardShouldPersistTaps="handled"
      >
        {CHIPS.map(({ label }) => (
          <TouchableOpacity
            key={label}
            style={[styles.chip, chip === label && styles.chipChosen]}
            onPress={() => setChip(label)}
            activeOpacity={0.7}
            accessibilityRole="button" accessibilityLabel={label}
            accessibilityState={{ selected: chip === label }}
          >
            <Text style={[styles.chipText, chip === label && styles.chipTextChosen]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Content — FlatList instead of ScrollView so 75+ recipe rows
          virtualize. FadeInView is dropped for off-screen rows because
          FlatList recycles cells and a per-row animation on a recycled cell
          flickers; the perceived win from virtualization is bigger than the
          mount-in animation. */}
      {isLoading || (data === undefined && !isError) ? (
        <ScrollView style={styles.list} contentContainerStyle={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading recipes…</Text>
          <StyleCLoadingLines lead="tile" />
        </ScrollView>
      ) : (
        <FlatList
          ref={list}
          testID="recipes-list"
          style={styles.list}
          contentContainerStyle={styles.listContent}
          data={rows}
          keyExtractor={(row) => row.id}
          renderItem={renderItem}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={8}
          windowSize={7}
          removeClippedSubviews
          ListHeaderComponent={
            <>
              {saveFailed && !foodAnswered(profile) ? (
                <StyleCNotice title="Couldn't save">Profile changes were not saved. Check the connection and try again.</StyleCNotice>
              ) : null}
              {allergenGuide.hiddenNames.length > 0 ? (
                <Text style={styles.hiddenNote}>
                  {`Recipes that list ${listWords(allergenGuide.hiddenNames, 'or')} are hidden.`}
                </Text>
              ) : allergenGuide.rule === 'on' && currentUser && !foodAnswered(profile) ? (
                <LineButton words="Any food allergies?" link="Add them" after=" and those recipes stay out." onPress={() => setAllergyPromptVisible(true)} />
              ) : null}
              {/* Not over an empty list: there the one way out stands under the reason, and its "Show all" is another. */}
              {!diet || rows.length === 0 ? null : everything ? (
                <LineButton words="Showing all recipes." link={diet.undo} onPress={() => setEverything(false)} />
              ) : (
                <LineButton words={`${diet.is}, as on your profile.`} link="Show all" onPress={() => setEverything(true)} />
              )}
              {rows.length > 0 && 'recipe' in rows[0] ? <View style={styles.perServingRow}><PerServing /></View> : null}
            </>
          }
          refreshControl={
            <RefreshControl
              refreshing={pulling}
              onRefresh={onRefresh}
              tintColor={colors.accent}
            />
          }
          ListEmptyComponent={
            isError && all.length === 0 ? (
              // The warm notice and a Try again button (C_error), not a centred icon: the same words as before.
              <View style={styles.errorBlock}>
                <StyleCNotice title={showingSaved ? "Couldn't load saved recipes" : "Couldn't load recipes"}>
                  Pull down to try again.
                </StyleCNotice>
                <PrimaryButton label="Try again" onPress={() => refetch()} disabled={isRefetching} haptic={false} />
              </View>
            ) : nothingFits && diet ? (
              <>
                <View style={low && styles.emptyLow}>
                  <StyleCEmpty icon="restaurant-outline" title="Nothing here fits your profile." subtitle={`${diet.is}, as on your profile.`} />
                </View>
                <PrimaryButton label="Show all" onPress={() => setEverything(true)} haptic={false} />
              </>
            ) : showingSaved && !searching ? (
              <StyleCEmpty
                icon="bookmark-outline"
                title="No saved recipes"
                subtitle="Recipes you save from a recipe page appear here."
              />
            ) : (searching || chip !== ALL) && !noneYet ? (
              <>
                <View style={low ? styles.emptyLow : searching && styles.emptySearch}>
                  <StyleCEmpty icon="restaurant-outline" title="No matches" subtitle="Try a different search or filter." />
                </View>
                {all.length > 0 || showingSaved ? <PrimaryButton label="Show all" onPress={() => { setSearch(''); setChip(ALL); }} haptic={false} /> : null}
              </>
            ) : (
              <StyleCEmpty icon="restaurant-outline" title="No recipes yet" subtitle="Recipes available to this account appear here." />
            )
          }
        />
      )}

      {/* Opens by itself once for lean-onboarded users without an answer, and from the line over the list. */}
      <AllergySafetyPrompt
        visible={allergyPromptVisible && allergenGuide.settled}
        rule={allergenGuide.rule}
        onDismiss={() => setAllergyPromptVisible(false)}
        onSubmit={handleAllergySubmit}
        onLater={handleAllergyLater}
      />
    </StyleCPaper>
    </Screen>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────
const makeStyles = (colors: SemanticTokens) =>
  StyleSheet.create({
  // Screen owns the inset top (forest via useStyleCScreen); the masthead and paper are Style C.
  bare: { paddingTop: 20 },

  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    // Underlined field (C_grocery "Add an item"), not a box.
    marginHorizontal: 24,
    marginBottom: 12,
    borderBottomWidth: 1,
    borderColor: colors.textPrimary,
    minHeight: 48,
  },
  searchIcon: { marginRight: 10 },
  clear: { width: 44, height: 44, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  searchInput: { ...typography.body, fontSize: 17, flex: 1, minWidth: 0, color: colors.textPrimary, minHeight: 48 },

  chipRow: { minHeight: 44, flexGrow: 0, flexShrink: 0, marginBottom: 8 },
  chipContent: { paddingHorizontal: 24, gap: 8, alignItems: 'center' },
  chip: {
    paddingHorizontal: 16,
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: radius.chip,
    borderWidth: 1,
    borderColor: colors.border,
  },
  chipChosen: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { ...typography.bodySmall, color: colors.textMuted },
  chipTextChosen: { color: colors.textOnAccent },

  list: { flex: 1 },
  listContent: { paddingHorizontal: 24, paddingBottom: 40 },
  // The small capitals over a part, as "Recipes to prep" on the Prep guide.
  heading: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', fontSize: 11.5, lineHeight: 14, letterSpacing: 2, color: colors.textMuted },
  headingRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', columnGap: 16, rowGap: 6, paddingTop: 14 },
  perServingRow: { flexDirection: 'row', paddingTop: 8 },
  hiddenNote: { ...typography.bodySmall, color: colors.textMuted, paddingTop: 8 },
  lineButton: { minHeight: 44, justifyContent: 'center', paddingVertical: 6 },
  lineText: { ...typography.bodySmall, color: colors.textMuted },
  lineLink: { color: colors.accent, textDecorationLine: 'underline' },

  // On a low phone the reason stands closer to the chips and to its button, so "Show all" is in sight without a scroll.
  emptyLow: { marginTop: -42, marginBottom: -36 },
  // While words are typed the keyboard is open: the reason stands a little higher, over it.
  emptySearch: { marginTop: -30, marginBottom: -12 },
  errorBlock: { paddingTop: 24, gap: 16 },
  loadingContainer: { paddingHorizontal: 24, paddingTop: 24, gap: 16 },
  loadingText: { ...typography.bodySmall, color: colors.textMuted },
  });
