import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  Pressable,
  Animated,
  useWindowDimensions,
  type GestureResponderEvent,
  type TextInput,
} from 'react-native';
import HapticPressable from '../HapticPressable';
import { layout, radius, typography, withAlpha, type SemanticTokens } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { TextLink } from '../../ui';
import { useWindowInsets } from '../../ui/layout/ScreenArea';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import { SearchResult, MEAL_SECTIONS } from '../../utils/log/types';
import { MealType } from '../../types';
import type { PastMeal } from '../../hooks/useFoodBrowse';
import type { PlanMealSheet } from '../../screens/client/mealplan/planMeal';
import { clockOf } from '../../utils/log/foodTimeline';
import FoodSearchView, { type BrowseTab } from './FoodSearchView';
import type { SavedPart } from './SavedMealsTab';
import MealChoiceRow from './MealChoiceRow';
import ManualFoodEntryForm, { ManualFields } from './ManualFoodEntryForm';
import SheetGrip from './SheetGrip';
import { SheetGlyph } from './AddSheetGlyphs';
import { ActionMenu } from '../messaging/ActionMenu';
import { chooseMealPhoto, closeMealPhoto, mealPhotoBusy, mealPhotoFollows, mealPhotoOffered, type MealPhotoSource } from '../../utils/log/mealPhoto';

// MEAL-PHOTO-M (R2): the app's ActionMenu (iOS draws its own action sheet, with its own Cancel).
const PHOTO_ROWS = [
  { key: 'camera', label: 'Take photo', icon: 'camera-outline' },
  { key: 'library', label: 'Choose from library', icon: 'images-outline' },
] as const;

interface Props {
  visible: boolean;
  activeMealType: MealType;
  /** UI-3d: when set (the Food tab's Extras "Add"), the meal choice shows and a tap files the next food under that meal. */
  onMealChange?: (mealType: MealType) => void;
  onClose: () => void;
  addedFoodName?: string | null;

  searchQuery: string;
  onSearchChange: (query: string) => void;
  onClearSearch: () => void;
  onRetrySearch: () => void;
  searching: boolean;
  showSlowMessage: boolean;
  searchError: string | null;
  searchResults: SearchResult[];
  didYouMean: SearchResult[];

  recentTab: BrowseTab;
  onRecentTabChange: (tab: BrowseTab) => void;
  recentFoods: SearchResult[];
  frequentFoods: SearchResult[];
  browseUnavailable?: boolean;
  browseLoading?: boolean;
  /** FOOD-PAGES-WEEK-ONE-M: LogScreen decides when the search box takes the keyboard by itself. */
  searchBox?: React.Ref<TextInput>;
  onShow?: () => void;
  /** FOOD-C2-MATCH-M: opened from the day's "Photo of a meal": the photo choice comes up as soon as the sheet stands. */
  photoFirst?: boolean;
  onTouched?: () => void;

  onSelectFood: (food: SearchResult) => void;
  /** FOOD-SEARCH-M (WS3): the server's corrected words, passed on to the search view's typo note. */
  correctedQuery?: string | null;

  repeatMeal?: PastMeal | null;
  repeatMealTitle?: string;
  onRepeatMeal?: () => void;

  manualMode: boolean;
  /** "Not found? Enter manually" passes the typed words as the food's name; the other ways in pass nothing. */
  onEnterManualMode: (name?: string) => void;
  onExitManualMode: () => void;

  manualFields: ManualFields;
  onManualFieldChange: (field: keyof ManualFields, value: string) => void;
  onManualLog: () => void;
  /** QUICK-ADD: this server takes a food without its carbs and fat. */
  carbsFatOptional?: boolean;
  saving?: boolean;
  portionPicker?: React.ReactNode;
  /**
   * REFINE-968 (operator ruling 3): whether a food saved now files under today (LogScreen passes the save's own day
   * rule). When it does, the title is "Add at {clock}" over the meal (C_add); otherwise, or when absent, "Add to {meal}".
   */
  savesToday?: () => boolean;
  /**
   * PLAN-SWAPS-M (R4, C_something): opened from a coach's plan meal ("Something else" with its plan link). The title is
   * "Something else" with "Instead of {meal}" under it, the coach's swaps sit over the search field and the footnote
   * under it. Absent (every other open), the sheet is main's.
   */
  planMeal?: PlanMealSheet;
  /** KITCHEN-DOOR-M (R3): the Saved meals tab with Open Kitchen; LogScreen passes it only to a sheet with no link. */
  saved?: SavedPart;
  /** BOWL-PHONE: the restaurant builder's door, under the search box. */
  underSearch?: React.ReactNode;
  /** ROMAN-LOGS-M: opened from the box in Roman's chat: its own title, no photo of a meal, and the word on the manual form's button. */
  fromBox?: { title?: string; manualLabel?: string };
}

const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

/** The phone's minute, read at each render and moved on by a 60 s tick while the sheet is open (the Food day's tick
 *  shape), so a sheet reopened later never shows the minute it last closed on. */
function useSheetClock(on: boolean): number {
  const [, tick] = useState(0);
  useEffect(() => {
    if (!on) return undefined;
    const id = setInterval(() => tick((n) => n + 1), 60 * 1000);
    return () => clearInterval(id);
  }, [on]);
  return nowMinutes();
}

/** A downward pull on the top of the sheet closes it (the swipe iOS gave the page sheet); a short pull springs back. */
function usePullToClose(shut: () => boolean) {
  const pull = useRef(new Animated.Value(0)).current;
  const from = useRef(0);
  const dy = (e: GestureResponderEvent) => e.nativeEvent.pageY - from.current;
  const back = () => Animated.spring(pull, { toValue: 0, useNativeDriver: true }).start();
  const handlers = {
    onTouchStart: (e: GestureResponderEvent) => { from.current = e.nativeEvent.pageY; },
    onMoveShouldSetResponder: (e: GestureResponderEvent) => dy(e) > 8,
    onResponderMove: (e: GestureResponderEvent) => pull.setValue(Math.max(0, dy(e))),
    onResponderRelease: (e: GestureResponderEvent) => { if (!(dy(e) > 80 && shut())) back(); },
    onResponderTerminate: back,
  };
  return { pull, handlers };
}

export default function FoodSearchModal(props: Props) {
  const {
    visible,
    activeMealType,
    onClose,
    manualMode,
    onEnterManualMode,
    onExitManualMode,
    manualFields,
    onManualFieldChange,
    onManualLog,
  } = props;
  const { semanticColors: sc } = useTheme();
  const styles = makeStyles(sc);
  // OFFLINE-BAND-ROOT-M: a Modal draws from the window's top, over the band: the window's insets, not the area's.
  const insets = useWindowInsets();
  const { height } = useWindowDimensions();
  // C_add's markup: 90% of the space between the status bar and the home indicator, the sheet then running on under the
  // home indicator (its bottom padding), as the GOAL frame draws it.
  const sheetHeight = (height - insets.top - insets.bottom) * 0.9 + insets.bottom;
  // REFINE-968 (ruling 2): the sheet sits over the day. The dim and the pull close it through the same onClose as the
  // close, Done and the system Back, and nothing closes it while a food saves.
  const shut = () => { if (props.saving) return false; onClose(); return true; };
  const { pull, handlers } = usePullToClose(shut);
  const portionOpen = !!props.portionPicker;
  useEffect(() => { if (visible) pull.setValue(0); }, [visible, portionOpen, pull]);
  // REFINE-968 (ruling 3): the day rule is read again on each tick of the clock.
  const now = useSheetClock(visible && !!props.savesToday);
  const meal = MEAL_SECTIONS.find((s) => s.type === activeMealType)?.label;
  const at = props.savesToday?.() ? clockOf(now) : null;
  const title = at ? `Add at ${at}` : `Add to ${meal}`;
  // MEAL-PHOTO-M: a photo kept by this sheet is let go when it closes or unmounts (R7), with one line when no food took
  // it, and it follows the meal choice (FIX-992R2). Where the tile stands: mealPhotoOffered.
  useEffect(() => (visible ? closeMealPhoto : undefined), [visible]);
  useEffect(() => { mealPhotoFollows(activeMealType); }, [activeMealType]);
  const [photoMenu, setPhotoMenu] = useState(false);
  const onMealPhoto = !props.fromBox && mealPhotoOffered() ? () => { if (!mealPhotoBusy()) setPhotoMenu(true); } : undefined;

  // PLAN-SWAPS-M (R4, C_something): a plan meal's Something else has its own title and no meal line.
  const head = props.planMeal ? 'Something else' : props.fromBox?.title ?? title;
  const mealLine = props.planMeal ? null : at;
  // Over the foods these two scroll with them: standing still they left no room for a food with text at 200 percent.
  const over = (
    <>
      {props.onMealChange ? <MealChoiceRow testID="food-search-meals" value={activeMealType} onChange={props.onMealChange}
        disabled={props.saving} style={styles.mealRow} /> : null}
      {props.addedFoodName ? <Text style={styles.addedMessage} accessibilityLiveRegion="polite">Added {props.addedFoodName}.</Text> : null}
    </>
  );
  return (
    <Modal testID="food-search-sheet" visible={visible} animationType="slide" transparent statusBarTranslucent onRequestClose={onClose}
      onShow={() => { props.onShow?.(); if (props.photoFirst) onMealPhoto?.(); }}>
      <KeyboardAvoidingView
        style={[styles.over, { paddingTop: insets.top }]}
      >
        <Pressable testID="food-search-dim" style={[StyleSheet.absoluteFill, styles.dim]} onPress={shut}
          accessible={false} importantForAccessibility="no" />
        <Animated.View testID="food-search-frame" accessibilityViewIsModal onTouchStart={props.onTouched}
          style={[styles.sheet, { height: sheetHeight, transform: [{ translateY: pull }] }]}>
          {/* The strip under the home indicator takes the colour that stands over it: the portion's page or the sheet's surface. */}
          <View style={[styles.clip, { paddingBottom: insets.bottom }, portionOpen && { backgroundColor: sc.bgPrimary }]}>
            {portionOpen ? (
              <>
                {props.portionPicker}
                {/* Over the portion picker's own grab (QuantityPickerModal draws it), so the pull works there too. */}
                <View testID="food-search-drag" style={styles.portionPull} {...handlers} />
              </>
            ) : (
              <>
                <View testID="food-search-drag" {...handlers}>
                  <SheetGrip />
                  <View style={styles.modalHeader}>
                    <View style={styles.titleBlock} accessible accessibilityRole="header"
                      accessibilityLabel={mealLine ? `${head}, ${meal}` : head}>
                      <Text testID="food-search-title" style={styles.modalTitle}>{head}</Text>
                      {mealLine ? <Text testID="food-search-meal" style={styles.mealLine}>{meal}</Text> : null}
                    </View>
                    {props.addedFoodName ? (
                      <TextLink label="Done" tone="accent" underline={false} disabled={props.saving} onPress={onClose} style={styles.closeButton} />
                    ) : (
                      <HapticPressable intent="light" onPress={onClose} disabled={props.saving} style={styles.closeButton} accessibilityRole="button" accessibilityLabel="Close food search">
                        <SheetGlyph name="close" size={22} color={sc.textPrimary} />
                      </HapticPressable>
                    )}
                  </View>
                  {props.planMeal ? <Text testID="food-search-instead" style={styles.instead}>{props.planMeal.instead}</Text> : null}
                </View>

                {manualMode ? over : null}
                <View style={styles.modalContainer}>
                  {!manualMode ? (
                    <FoodSearchView
                      over={over}
                      underSearch={props.underSearch}
                      searchQuery={props.searchQuery}
                      onSearchChange={props.onSearchChange}
                      onClearSearch={props.onClearSearch}
                      onRetrySearch={props.onRetrySearch}
                      searching={props.searching}
                      showSlowMessage={props.showSlowMessage}
                      searchError={props.searchError}
                      searchResults={props.searchResults}
                      didYouMean={props.didYouMean}
                      correctedQuery={props.correctedQuery}
                      recentTab={props.recentTab}
                      onRecentTabChange={props.onRecentTabChange}
                      recentFoods={props.recentFoods}
                      frequentFoods={props.frequentFoods}
                      browseUnavailable={props.browseUnavailable}
                      browseLoading={props.browseLoading}
                      searchBox={props.searchBox}
                      onSelectFood={props.onSelectFood}
                      planMeal={props.planMeal}
                      repeatMeal={props.repeatMeal}
                      repeatMealTitle={props.repeatMealTitle}
                      onRepeatMeal={props.onRepeatMeal}
                      saving={props.saving}
                      onEnterManualMode={onEnterManualMode}
                      onMealPhoto={onMealPhoto}
                      saved={props.saved}
                    />
                  ) : (
                    <ManualFoodEntryForm
                      fields={manualFields}
                      onFieldChange={onManualFieldChange}
                      onBack={onExitManualMode}
                      onSubmit={onManualLog}
                      carbsFatOptional={props.carbsFatOptional}
                      saving={props.saving}
                      confirmLabel={props.fromBox?.manualLabel}
                    />
                  )}
                </View>
              </>
            )}
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
      <ActionMenu visible={photoMenu} options={PHOTO_ROWS} onClose={() => setPhotoMenu(false)}
        onSelect={(key) => { void chooseMealPhoto(activeMealType, key as MealPhotoSource); }} />
    </Modal>
  );
}

const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  addedMessage: { ...typography.bodySmall, color: sc.accentText, paddingHorizontal: layout.gutter, paddingTop: 12 },
  closeButton: { minWidth: layout.touchMin, minHeight: layout.touchMin, alignItems: 'center', justifyContent: 'center' },
  mealRow: { marginHorizontal: layout.gutter, marginTop: 12 },
  modalContainer: {
    flex: 1,
  },
  // REFINE-968 (C_add.html :110 .c-sheet): the day shows under an ink dim at 0.36; the sheet sits at the bottom.
  over: { flex: 1, justifyContent: 'flex-end' },
  dim: { backgroundColor: withAlpha(sc.textPrimary, 0.36) },
  // :59 .sheet: the surface fill (ruling 9), top corners 24, shadow 0 -4 12 at 0.08 (iOS; a radius of half the blur).
  // It shrinks above the keyboard rather than running under the status bar.
  sheet: {
    flexShrink: 1,
    backgroundColor: sc.bgSurface,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    shadowColor: sc.textPrimary,
    shadowOffset: { width: 0, height: -4 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  clip: { flex: 1, overflow: 'hidden', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet },
  // The portion picker's grab area: 10 above, 5, 14 below (QuantityPickerModal's own grip), across the sheet.
  portionPull: { position: 'absolute', top: 0, left: 0, right: 0, height: 29 },
  // :155 .row: the title block left, the close's 44 pt box at the right edge of the gutter.
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.gutter,
  },
  titleBlock: { flex: 1 },
  // :45 .h2: Cormorant 500 24/30.
  modalTitle: {
    fontFamily: typography.h3.fontFamily,
    fontWeight: typography.h3.fontWeight,
    fontSize: 24,
    lineHeight: 30,
    color: sc.textPrimary,
  },
  // :49 .meta: Inter 14/20, muted.
  mealLine: { fontFamily: typography.bodySmall.fontFamily, fontSize: 14, lineHeight: 20, color: sc.textMuted },
  // PLAN-SWAPS-M, C_something .meta (C2-B-06): Inter 15, muted, under the title.
  instead: { fontFamily: typography.bodySmall.fontFamily, fontSize: 15, lineHeight: 21, color: sc.textMuted, paddingHorizontal: layout.gutter, marginTop: 6 },
});
