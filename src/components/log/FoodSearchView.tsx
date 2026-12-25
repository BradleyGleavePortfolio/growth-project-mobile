import React from 'react';
import {
  View,
  StyleSheet,
  TextInput,
  FlatList,
  ActivityIndicator,
  Image,
  useWindowDimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, gold, layout, radius, typography } from '../../theme/tokens';
import HapticPressable from '../HapticPressable';
import { QuietOverline } from '../../ui/sections/QuietSection';
import { useTheme } from '../../theme/useTheme';
import { TextLink } from '../../ui';
import { QuietText as Text } from '../../ui/progress/QuietBar';
import FoodImage from '../FoodImage';
import { SearchResult } from '../../utils/log/types';
import { drawingFor } from '../../utils/log/foodDrawing';
import type { PastMeal } from '../../hooks/useFoodBrowse';
import { formatPortion } from '../../utils/log/quickLog';
import { calcMacros } from '../../utils/log/macros';
import { labelServingFacts } from '../../utils/log/labelServing';
import { SheetGlyph } from './AddSheetGlyphs';
import { MealArt } from '../../screens/client/mealplan/planStyleC';
import type { PlanMealSheet } from '../../screens/client/mealplan/planMeal';
import OpenFoodFactsCredit from './OpenFoodFactsCredit';
import SavedMealsTab, { DOOR_WORDS, type SavedPart } from './SavedMealsTab';

/** The sheet's browse tabs; 'saved' (KITCHEN-DOOR-M) only in a sheet passed its saved part. */
export type BrowseTab = 'recent' | 'frequent' | 'saved';
const TAB_WORDS: Record<BrowseTab, string> = { recent: 'Recent', frequent: 'Frequent', saved: DOOR_WORDS.tab };

interface Props {
  /** What the sheet puts over the tools, first in the block that scrolls with the foods. */
  over?: React.ReactNode;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  onClearSearch: () => void;
  onRetrySearch: () => void;
  searching: boolean;
  showSlowMessage: boolean;
  searchError: string | null;
  searchResults: SearchResult[];
  didYouMean: SearchResult[];
  /** FOOD-SEARCH-M (WS3): the words the server says it searched instead of the typed ones; absent from today's server. */
  correctedQuery?: string | null;

  recentTab: BrowseTab;
  onRecentTabChange: (tab: BrowseTab) => void;
  recentFoods: SearchResult[];
  frequentFoods: SearchResult[];
  // No day of the week could be read: an empty list is not "nothing logged".
  browseUnavailable?: boolean;
  // FOOD-PAGES-WEEK-ONE-M: nor is it while the week is still being read.
  browseLoading?: boolean;
  /** The box never takes the keyboard by itself: it would cover the foods. LogScreen focuses it when there are none. */
  searchBox?: React.Ref<TextInput>;

  onSelectFood: (food: SearchResult) => void;
  /**
   * Quick add; "Not found? Quick add it" passes the typed words as its name, every other way in passes nothing. Absent
   * (MEAL-FOODS-BASE-M, a page that is not a day): neither stands here, and no line of this list names them.
   */
  onEnterManualMode?: (name?: string) => void;
  /** MEAL-FOODS-BASE-M: what Recent and Frequent say with no food on them. A page without Quick add passes them. */
  emptyWords?: { title: string; line: string };
  /** PLAN-SWAPS-M (R4): the plan meal's Something else: the coach's swaps over the search field, the footnote under it. */
  planMeal?: PlanMealSheet;

  // Most recent earlier meal in this slot, offered as a one-tap repeat.
  repeatMeal?: PastMeal | null;
  repeatMealTitle?: string;
  onRepeatMeal?: () => void;
  saving?: boolean;
  /** MEAL-PHOTO-M: opens the photo chooser; absent (Android, R3), column 2 stays empty as before. */
  onMealPhoto?: () => void;
  /** KITCHEN-DOOR-M (R3): the Saved meals tab, only in a sheet with no plan or usual-meal link. */
  saved?: SavedPart;
}

const shownNumber = (value: number) => Number.isFinite(value) ? String(Math.round(value)) : '—';

// STYLEC-916 (C2 C_add): one portion and protein line, and the calories of that same portion.
// A food from the log shows the portion logged last time; any other food shows its nutrition basis.
export function foodRowFacts(item: SearchResult): { line: string; kcal: string } {
  let portion = item.nutrient_basis === 'PER_SERVING' ? (item.serving_size || '1 serving') : '100 g';
  let { calories, protein } = item;
  // FOOD-SEARCH-M: a label serving the server sent shows as its default pick logs it (one serving, labelServing.ts).
  const label = labelServingFacts(item);
  if (label) ({ portion, calories, protein } = label);
  if (item.last_quantity && item.last_quantity > 0 && item.last_unit) {
    const last = calcMacros(item, item.last_quantity, item.last_unit);
    portion = formatPortion(item.last_quantity, item.last_unit);
    calories = last.calories;
    protein = last.protein;
  }
  const line = [item.brand, portion, `${shownNumber(protein)} g protein`].filter(Boolean).join(', ');
  return { line, kcal: Number.isFinite(calories) ? String(Math.round(calories)) : '—' };
}

function FoodThumb({ item }: { item: SearchResult }) {
  const styles = makeStyles(useTheme().semanticColors);
  // FOOD-IMAGES-M R6: the photo that failed on this row; a new image_url on the row shows again.
  const [failedUri, setFailedUri] = React.useState<string | null>(null);
  if (item.image_url && item.image_url !== failedUri) {
    const uri = item.image_url;
    return (
      <Image
        source={{ uri }}
        style={styles.foodThumb}
        resizeMode="cover"
        onError={() => setFailedUri(uri)}
      />
    );
  }
  // REFINE-968 (ruling 6), FOOD-IMAGES-M (#192-E6): with no photo, the stock photo, else the C_add cream tile with the
  // food group's drawing (the bowl with no group).
  return <FoodImage name={item.name || '?'} size={48} drawn drawing={drawingFor(item.name, item.food_group)} />;
}

function FoodRow({ item, onPress }: { item: SearchResult; onPress: () => void }) {
  const styles = makeStyles(useTheme().semanticColors);
  const facts = foodRowFacts(item);
  return (
    <HapticPressable
      intent="light"
      style={styles.searchResultItem}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${item.name}, ${facts.line}, ${facts.kcal} kcal`}
    >
      <FoodThumb item={item} />
      <View style={styles.searchResultLeft}>
        <Text style={styles.searchResultName}>{item.name}</Text>
        <Text style={styles.searchResultMacros}>{facts.line}</Text>
      </View>
      <Text style={styles.searchResultCals}>{facts.kcal}</Text>
    </HapticPressable>
  );
}

export default function FoodSearchView({
  over,
  searchQuery,
  onSearchChange,
  onClearSearch,
  onRetrySearch,
  searching,
  showSlowMessage,
  searchError,
  searchResults,
  didYouMean,
  correctedQuery,
  recentTab,
  onRecentTabChange,
  recentFoods,
  frequentFoods,
  browseUnavailable,
  browseLoading,
  searchBox,
  onSelectFood,
  onEnterManualMode,
  emptyWords,
  planMeal,
  repeatMeal,
  repeatMealTitle,
  onRepeatMeal,
  saving,
  onMealPhoto,
  saved,
}: Props) {
  const { semanticColors: sc } = useTheme();
  const styles = makeStyles(sc);
  // Past 100% text the manual tile takes two shares (REFINE-968's rule), so its words stay inside the tile. With Photo of
  // a meal in column 2 the row keeps the drawing's three equal columns: a quarter of 320 pt cannot hold "Photo" at 130%
  // (MEAL-PHOTO-M R1), and a third holds "Quick" and "Photo" both.
  const wideTile = useWindowDimensions().fontScale > 1 && !onMealPhoto;
  const browseList = recentTab === 'recent' ? recentFoods : frequentFoods;
  const showList = searchQuery.length >= 2 ? searchResults : browseList;
  const showEmpty =
    searchQuery.length >= 2 && !searching && searchResults.length === 0 && didYouMean.length === 0;
  const searchingNow = searchQuery.length >= 2;
  // PLAN-SWAPS-M (C_something): the swaps show until a search is typed.
  const swaps = planMeal && !searchingNow ? planMeal.swaps : [];
  // KITCHEN-DOOR-M: with Saved meals chosen and no search typed, the tab replaces the whole list (rows, header, empty line).
  const savedOn = !!saved && recentTab === 'saved' && !searchingNow;
  // FOOD-SEARCH-M (WS1, WS2): "Not found?" only once the search has answered; a failed, offline or unanswered search
  // keeps "Enter manually". It opens Quick add named with the typed words (a string, never the press event).
  const answered = searchingNow && !searching && !searchError;
  const quickAddIt = onEnterManualMode && (() => onEnterManualMode(searchQuery.trim()));
  const corrected = searchingNow && !showEmpty ? correctedQuery?.trim() : '';
  // Under answered rows; with no results it is the empty state's own action, so it shows once.
  const footerLink = !quickAddIt || !searchingNow || (answered && showEmpty) ? null : answered ? (
    <TextLink label="Not found? Quick add it" tone="accent" onPress={quickAddIt} style={styles.manualLink} />
  ) : (
    <TextLink label="Enter manually" tone="accent" onPress={() => onEnterManualMode?.()} style={styles.manualLink} />
  );
  // D-OFF (WS4): one credit line under the list while an Open Food Facts row, live or stored, is on screen.
  const offRows = [...showList, ...didYouMean].some((item) => item.from_open_food_facts);

  // Why a saved meal was not added stands over its rows: tapped further down, the list goes back up to that line.
  const list = React.useRef<FlatList<SearchResult>>(null);
  const place = React.useRef({ top: 0, at: 0 });
  React.useEffect(() => {
    if (saved?.failure && place.current.at > place.current.top) list.current?.scrollToOffset({ offset: place.current.top, animated: false });
  }, [saved?.failure]);
  // A search takes the tools and the tabs over the box away, or puts them back: a list that was scrolled starts at its top
  // again, or the box one types in slides out of sight.
  React.useEffect(() => {
    if (place.current.at > 0) list.current?.scrollToOffset({ offset: 0, animated: false });
  }, [searchingNow]);

  const top = (
    <>
      {over}
      {swaps.length > 0 && planMeal?.heading ? (
        <View style={styles.swaps} testID="food-search-swaps">
          <Text style={styles.swapsHeading} accessibilityRole="header" accessibilityLabel={planMeal.heading}
            testID="food-search-swaps-heading">{planMeal.heading.toUpperCase()}</Text>
          {swaps.map((w) => (
            <HapticPressable key={w.id} intent="light" style={styles.swapRow} onPress={() => onSelectFood(w.food)} disabled={saving}
              accessibilityRole="button" accessibilityLabel={w.label} accessibilityHint={w.hint} testID={`food-search-swap-${w.id}`}>
              <View style={styles.swapArt}><MealArt slot={planMeal.slot} /></View>
              <View style={styles.searchResultLeft}>
                <Text style={styles.searchResultName}>{w.name}</Text>
                <Text style={styles.searchResultMacros}>{w.line}</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={sc.accentText} />
            </HapticPressable>
          ))}
        </View>
      ) : null}
      {!searchingNow && onEnterManualMode ? (
        // REFINE-968 (C_add.html :121 .c-big2): the drawn three columns, main's manual entry in the first with the drawn
        // "Quick add" words and bolt (QUICKADD-968; the drawing has it third, working tiles fill from the left); column 2
        // MEAL-PHOTO-M's Photo of a meal (iOS), column 3 holds its place for a later barcode tile (never a dead tile).
        <View style={styles.toolsRow} testID="food-tools">
          <HapticPressable
            intent="light"
            containerStyle={[styles.toolCell, wideTile && styles.toolCellWide]}
            style={styles.toolTile}
            onPress={() => onEnterManualMode()}
            accessibilityRole="button"
            accessibilityLabel="Quick add, enter a food manually"
          >
            <SheetGlyph name="bolt" size={24} color={sc.accentText} />
            <Text style={styles.toolTileText}>Quick add</Text>
          </HapticPressable>
          {onMealPhoto ? (
            <HapticPressable
              intent="light"
              containerStyle={styles.toolCell}
              style={styles.toolTile}
              onPress={onMealPhoto}
              accessibilityRole="button"
              accessibilityLabel="Photo of a meal"
              accessibilityHint="Take or choose a photo to keep with the next food you add"
            >
              <SheetGlyph name="camera" size={24} color={sc.accentText} />
              <Text style={styles.toolTileText}>Photo of a meal</Text>
            </HapticPressable>
          ) : <View style={styles.toolCell} />}
          <View style={styles.toolCell} />
        </View>
      ) : null}
      <View style={[styles.searchBar, (searchingNow || !onEnterManualMode) && styles.searchBarAlone]} testID="food-search-line">
        <SheetGlyph name="search" size={22} color={sc.textMuted} />
        <TextInput
          ref={searchBox}
          style={styles.searchInput}
          placeholder="Search foods..."
          placeholderTextColor={sc.textMuted}
          value={searchQuery}
          onChangeText={onSearchChange}
        />
        {searching && <ActivityIndicator size="small" color={sc.accentText} />}
        {searchQuery.length > 0 && (
          <HapticPressable intent="light" disableAnimation onPress={onClearSearch} style={styles.clearButton} accessibilityRole="button" accessibilityLabel="Clear food search">
            <Ionicons name="close-circle" size={18} color={colors.graphite} />
          </HapticPressable>
        )}
      </View>
      {planMeal ? <Text style={styles.footnote} testID="food-search-footnote">{planMeal.footnote}</Text> : null}
      {corrected ? <Text style={styles.footnote} testID="food-search-corrected">Showing results for "{corrected}"</Text> : null}

      {searchError && (
        <View style={styles.searchErrorBanner} accessibilityRole="alert" testID="food-search-error">
          <Ionicons name="information-circle-outline" size={16} color={colors.graphite} />
          <Text style={styles.searchErrorText}>{searchError}</Text>
        </View>
      )}

      {searching && showSlowMessage && (
        <View style={styles.slowSearchBanner}>
          <Text style={styles.slowSearchText}>Searching the food catalog…</Text>
        </View>
      )}

      {searchQuery.length < 2 && repeatMeal && repeatMeal.entries.length > 0 && onRepeatMeal ? (
        <View style={styles.repeatCard}>
          <View style={styles.repeatText}>
            <Text style={styles.repeatTitle}>{repeatMealTitle}</Text>
            <Text style={styles.repeatSubtitle} numberOfLines={2}>
              {repeatMeal.entries.map((e) => e.name).join(', ')} · {Math.round(repeatMeal.calories)} kcal
            </Text>
          </View>
          <HapticPressable
            intent="medium"
            style={[styles.repeatButton, saving && styles.repeatButtonBusy]}
            onPress={onRepeatMeal}
            disabled={saving}
            accessibilityRole="button"
            accessibilityLabel={`${repeatMealTitle}: add all ${repeatMeal.entries.length} ${repeatMeal.entries.length === 1 ? 'food' : 'foods'}`}
          >
            {saving && !saved?.savingId ? (
              <ActivityIndicator size="small" color={sc.accentText} />
            ) : (
              <Text style={styles.repeatButtonText}>Add all</Text>
            )}
          </HapticPressable>
        </View>
      ) : null}

      {searchQuery.length < 2 && (
        <View style={styles.tabRow} testID="food-search-tabs">
          {(saved ? (['recent', 'frequent', 'saved'] as const) : (['recent', 'frequent'] as const)).map((tab) => (
            <HapticPressable
              key={tab}
              intent="light"
              disableAnimation
              style={[styles.tabChip, recentTab === tab && styles.tabChipActive]}
              onPress={() => onRecentTabChange(tab)}
              accessibilityRole="tab"
              accessibilityState={{ selected: recentTab === tab }}
            >
              <Text style={[styles.tabChipText, recentTab === tab && styles.tabChipTextActive]}>{TAB_WORDS[tab]}</Text>
            </HapticPressable>
          ))}
        </View>
      )}

      {didYouMean.length > 0 && (
        <View style={styles.didYouMeanContainer}>
          <View style={styles.didYouMeanHeaderRow}>
            <QuietOverline style={styles.overlineFlush}>Did you mean</QuietOverline>
          </View>
          {didYouMean.map((item, idx) => (
            <FoodRow key={`dym-${idx}`} item={item} onPress={() => onSelectFood(item)} />
          ))}
        </View>
      )}
    </>
  );
  // The whole block scrolls with the list, so every food can be reached on a small phone and with larger text. Saved meals
  // stand in the same list: the search box is one and the same on every tab and keeps its keyboard.
  // The list pads its rows by the gutter; the block keeps its own margins, so it sits out of that padding.
  const withTop = (head: React.ReactElement | null) => (
    <><View style={styles.bleed} onLayout={(e) => { place.current.top = e.nativeEvent.layout.height; }}>{top}</View>{head}</>
  );

  return (
    <View style={styles.modalBody}>
      <FlatList
        ref={list}
        onScroll={(e) => { place.current.at = e.nativeEvent.contentOffset.y; }}
        data={savedOn ? [] : showList}
        keyExtractor={(item, index) => `${item.id || item.name}-${index}`}
        ListHeaderComponent={withTop(
          savedOn && saved ? <SavedMealsTab part={saved} saving={saving} />
          : searchQuery.length < 2 && browseList.length === 0 ? browseLoading ? (
            // The search box's own spinner, while the week is read and no food stands here.
            <ActivityIndicator size="small" color={sc.accentText} style={styles.emptyStateContainer} testID="food-browse-loading" />
          ) : (
            <View style={styles.emptyStateContainer}>
              {browseUnavailable ? (
                <>
                  <Text style={styles.emptyStateTitle}>Recent foods could not load</Text>
                  <Text style={styles.emptyStateSubtitle}>{quickAddIt ? 'Check the connection, or tap Quick add to save this food now.' : 'Check your connection.'}</Text>
                </>
              ) : (
                <>
                  <Text style={styles.emptyStateTitle}>{emptyWords?.title ?? (recentTab === 'recent' ? 'No foods logged in the last 7 days' : 'No frequent foods yet')}</Text>
                  <Text style={styles.emptyStateSubtitle}>{emptyWords?.line ?? 'Search for a food above or enter its label details manually.'}</Text>
                </>
              )}
            </View>
          ) : showEmpty ? (
            <View style={styles.emptyStateContainer}>
              <Text style={styles.emptyStateTitle}>{searchError ? 'Search unavailable' : 'No results found'}</Text>
              {searchError ? (
                <>
                  {quickAddIt ? <Text style={styles.emptyStateSubtitle}>Check the connection and retry, or enter food details manually below.</Text> : null}
                  <HapticPressable intent="light" style={styles.retryButton} onPress={onRetrySearch}>
                    <Text style={styles.retryText}>Try again</Text>
                  </HapticPressable>
                </>
              ) : quickAddIt ? (
                <TextLink label="Not found? Quick add it" tone="accent" onPress={quickAddIt} />
              ) : null}
            </View>
          ) : null,
        )}
        renderItem={({ item }) => <FoodRow item={item} onPress={() => onSelectFood(item)} />}
        ListFooterComponent={!savedOn && (footerLink || offRows) ? (
          <>
            {footerLink}
            {offRows ? <OpenFoodFactsCredit /> : null}
          </>
        ) : null}
        contentContainerStyle={styles.searchList}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      />

    </View>
  );
}

const makeStyles = (sc: ReturnType<typeof useTheme>['semanticColors']) => StyleSheet.create({
  repeatCard: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: layout.gutter,
    marginTop: 12,
    marginBottom: 12,
    padding: 16,
    borderRadius: radius.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: sc.border,
    backgroundColor: sc.bgSurface,
    gap: 12,
  },
  repeatText: { flex: 1 },
  repeatTitle: { ...typography.h3, color: sc.textPrimary },
  repeatSubtitle: { fontSize: 13, lineHeight: 19, color: colors.graphite, marginTop: 2, fontVariant: ['tabular-nums'] },
  repeatButton: {
    minHeight: layout.touchMin,
    minWidth: 88,
    paddingHorizontal: 16,
    borderRadius: radius.chip,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: sc.accent,
  },
  repeatButtonBusy: { borderColor: sc.border },
  repeatButtonText: { color: sc.accentText, fontFamily: typography.bodyMd.fontFamily, fontSize: 14 },
  clearButton: { minWidth: layout.touchMin, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  modalBody: {
    flex: 1,
  },
  // REFINE-968, C_add.html :121-122 (.c-big2): three equal columns, gap 8, 12 above and below; the tile a 1 pt forest
  // border, corner 16, at least 72 tall, the 24 pt glyph above the label (gap 6), padding 8 12, Inter 500 15/19.
  toolsRow: { flexDirection: 'row', gap: 8, marginHorizontal: layout.gutter, marginTop: 12, marginBottom: 12 },
  toolCell: { flex: 1 },
  toolCellWide: { flex: 2 },
  toolTile: {
    // MEAL-PHOTO-M: with two working tiles each fills the row's height, as the drawn grid's tiles do.
    flexGrow: 1,
    minHeight: 72,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 6,
    alignItems: 'flex-start',
    justifyContent: 'center',
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: sc.accent,
  },
  toolTileText: { fontFamily: typography.bodyMd.fontFamily, fontSize: 15, lineHeight: 19, color: sc.accentText },
  // :112 (.c-search): gap 10, a 1.5 pt ink underline, at least 50 tall.
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: layout.gutter,
    gap: 10,
    minHeight: 50,
    borderBottomWidth: 1.5,
    borderBottomColor: sc.textPrimary,
  },
  searchBarAlone: { marginTop: 12 },
  searchInput: {
    minHeight: 44, fontFamily: 'Inter_400Regular',
    flex: 1,
    minWidth: 0,
    fontSize: 17,
    color: sc.textPrimary,
  },
  // :113-115 (.c-tabs): gap 22, 10 above and 2 below, a 1 pt line under the row; each tab at least 44 tall, Inter 500 15
  // muted, the active one ink over a 2 pt gold underline (gold[300], the app's gold for this underline; #C9A961 is
  // only named for Roman).
  tabRow: {
    flexDirection: 'row',
    // KITCHEN-DOOR-M (R2): three tabs wrap where they do not fit (P_food_ios320_130); two never wrap.
    flexWrap: 'wrap',
    rowGap: 1,
    marginHorizontal: layout.gutter,
    marginTop: 10,
    marginBottom: 2,
    gap: 22,
    borderBottomWidth: 1,
    borderBottomColor: sc.border,
  },
  tabChipActive: {
    borderBottomColor: gold[300],
  },
  tabChipText: {
    fontFamily: typography.bodyMd.fontFamily,
    fontSize: 15,
    lineHeight: 20,
    color: sc.textMuted,
  },
  // :120 (.c-li .ph): the photo tile 48, corner 12.
  foodThumb: {
    width: 48,
    height: 48,
    borderRadius: radius.input,
  },
  // :116 (.c-li): gap 12, at least 56 tall, padding 6 0, a line under (#EFE8DC is not a token: the hairline border).
  searchResultItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 6,
    minHeight: layout.rowMinHeight,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  // :117 (.nm): Cormorant 500 18/23.4.
  searchResultName: {
    fontFamily: typography.h3.fontFamily,
    fontWeight: typography.h3.fontWeight,
    fontSize: 18,
    lineHeight: 23.4,
    color: sc.textPrimary,
  },
  // :118 (.st): Inter 13/18.2, muted.
  searchResultMacros: {
    fontSize: 13,
    lineHeight: 18.2,
    color: sc.textMuted,
    fontVariant: ['tabular-nums'],
  },
  // :119 (.k): Inter 500 14, charcoal.
  searchResultCals: {
    fontFamily: typography.bodyMd.fontFamily,
    fontSize: 14,
    color: colors.charcoal,
    fontVariant: ['lining-nums', 'tabular-nums'],
  },
  manualLink: { marginTop: 16 },
  searchErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: layout.gutter,
    marginTop: 8,
    marginBottom: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  searchErrorText: {
    fontSize: 13,
    color: colors.graphite,
    flex: 1,
  },
  slowSearchBanner: {
    marginHorizontal: layout.gutter,
    marginTop: 8,
    marginBottom: 8,
  },
  slowSearchText: {
    fontSize: 13,
    color: colors.graphite,
  },
  tabChip: {
    minHeight: layout.touchMin,
    justifyContent: 'center',
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
    marginBottom: -1,
  },
  tabChipTextActive: {
    color: sc.textPrimary,
  },
  overlineFlush: { marginBottom: 0 },
  didYouMeanContainer: {
    marginHorizontal: layout.gutter,
    marginBottom: 10,
  },
  didYouMeanHeaderRow: {
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: sc.border,
  },
  emptyStateContainer: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 8,
    gap: 8,
  },
  emptyStateTitle: {
    ...typography.h3,
    color: sc.textPrimary,
    textAlign: 'center',
  },
  emptyStateSubtitle: {
    fontSize: 13,
    color: colors.graphite,
    textAlign: 'center',
    lineHeight: 19,
  },
  retryButton: { minHeight: layout.touchMin, justifyContent: 'center', paddingHorizontal: 24, marginTop: 4 },
  retryText: { color: sc.accentText, fontFamily: typography.bodyMd.fontFamily, fontSize: 14 },
  searchList: {
    paddingHorizontal: layout.gutter,
    paddingBottom: 80,
  },
  searchResultLeft: {
    flex: 1,
  },
  // PLAN-SWAPS-M, C_something (style_c.py :214-226): the eyebrow 10 under the "Instead of" line, Inter 600 11 tracked;
  // each swap a .c-li row (gap 12, at least 56, hairline under) with MealArt's tile, the serif name, the muted line, a chevron.
  swaps: { marginHorizontal: layout.gutter, marginTop: 10, marginBottom: 4 },
  swapsHeading: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 14, color: sc.textMuted, marginBottom: 6 },
  swapRow: {
    flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6, minHeight: layout.rowMinHeight,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: sc.border,
  },
  bleed: { marginHorizontal: -layout.gutter },
  // MealArt draws its 52 pt tile 10 from the words it follows; here it leads the row.
  swapArt: { marginLeft: -10, marginTop: -2 },
  // C_something .cap (C2-S-101): 13 muted, 10 under the field.
  footnote: { ...typography.bodySmall, fontSize: 13, lineHeight: 18, color: sc.textMuted, marginHorizontal: layout.gutter, marginTop: 10 },
});
