import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Alert,
  AppState,
  RefreshControl,
  Modal,
  TextInput,
  Platform,
  AccessibilityInfo,
  useWindowDimensions,
  type TextProps,
} from 'react-native';
import * as ReactQuery from '@tanstack/react-query';
import * as Navigation from '@react-navigation/native';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { useClientStore } from '../../store/clientStore';
import { MealType, FoodLog } from '../../types';
import { foodApi, logApi } from '../../services/api';
import type { ClientTodayResponse } from '../../api/mealTemplatesApi';
import { findPlanSlot, firstName, planMealParams, somethingElseSheet } from './mealplan/planMeal';
import PartOfMealSheet from '../../components/mealplan/PartOfMealSheet';
import type { Eaten } from '../../utils/log/mealFoods';
import { notifyPendingFoodLogs, syncFoodLogQueue } from '../../services/foodLogSync';
import { usePendingFoodLogCount } from '../../hooks/useFoodLogQueueSync';
import { useNetworkStatus, isEffectivelyOnline } from '../../hooks/useNetworkStatus';
import DaySelector from '../../components/DaySelector';
import WaterTracker from '../../components/WaterTracker';
import DailySummaryBar from '../../components/log/DailySummaryBar';
import MealSectionCard from '../../components/log/MealSectionCard';
import FoodSearchModal from '../../components/log/FoodSearchModal';
import DayNotice from '../../components/log/day/DayNotice';
import WaterRow from '../../components/log/day/WaterRow';
import AgainLine from '../../components/log/day/AgainLine';
import type { BrowseTab } from '../../components/log/FoodSearchView';
import type { SavedMealFailure, SavedPart } from '../../components/log/SavedMealsTab';
import { SAVED_MEALS_KEY, type SavedMeal } from '../../api/savedFoodsApi';
import { addSavedMeal, keptAddMeal } from './kitchen/kitchenAdd';
import MealChoiceRow from '../../components/log/MealChoiceRow';
import { FoodDayFrame, FoodDayGate } from '../../components/log/FoodDayView';
import { FoodDayMenu } from './kitchen/KitchenMenu';
import { featureFlags } from '../../config/featureFlags';
import type { DaySlot } from '../../utils/log/foodDay';
import { useUnitChange } from '../../components/log/useUnitChange';
import { QuantityPickerContent, portionStyles, PORTION_UNIT_ORDER } from '../../components/log/QuantityPickerModal';
import PortionRuler from '../../components/log/PortionRuler';
import SheetGrip from '../../components/log/SheetGrip';
import { fitTitle, fitUnitTabs, sheetRoom } from '../../components/log/portionFit';
import { ManualFields } from '../../components/log/ManualFoodEntryForm';
import { useMacroTargets } from '../../hooks/useMacroTargets';
import { useMacroDisplayMode } from '../../macros/macroDisplayStore';
import { useFoodBrowse, type PastMeal } from '../../hooks/useFoodBrowse';
import { SearchResult, MEAL_SECTIONS } from '../../utils/log/types';
import { firstPortion } from '../../utils/log/firstPortion';
import { amountIn, quantityMultiplier, parseQuantityInput, servingGrams, servingLine } from '../../utils/log/macros';
import { eatenOf } from '../../utils/log/foodTimeline';
import { initialEditPortion, editUnitsFor, editPortionMultiplier } from '../../utils/log/editPortion';
import { mapFoodItem, type RawFoodItem } from '../../utils/log/mapFoodItem';
import { handOnMealPhoto, mealPhotoOffered } from '../../utils/log/mealPhoto';
import { matchLoggedFoods, mergeWithLoggedMatches, queuePastMeal, repeatPastMeal } from '../../utils/log/quickLog';
import { undoLogged, type LoggedFood } from '../../utils/log/undoLogged';
import { dropQueued } from '../../services/foodLogQueue';
import { sessionGeneration } from '../../services/sessionFence';
import { countAnswered } from '../../utils/log/answeredFood';
import { carbsFatWords, notKnownIn } from '../../utils/log/notKnown';
import { countsInDay, isWaterNotSaved, type ShownWaterEntry } from '../../utils/log/queuedDay';
import type { PlanLink } from '../../utils/log/planLink';
import { addDays, getTodayString } from '../../utils/date';
import { dayForNewLog } from '../../utils/logDay';
import {
  submitSearchLogOffline,
  submitSearchLogOnline,
  submitManualLogOffline,
  submitManualLogOnline,
} from '../../utils/log/logSubmit';
import { track } from '../../lib/analytics';
import { HapticService } from '../../ui/haptics/haptics.service';
import { AnalyticsEvents } from '../../analytics/events';
import { ThemeContext, useTheme } from '../../theme/ThemeProvider';
import { colors as palette, gold, layout, radius, typography, type SemanticTokens } from '../../theme/tokens';
import { Screen, Overline, PrimaryButton, TextLink, useScreenInsets, footerBottomPadding } from '../../ui';
import HapticPressable from '../../components/HapticPressable';
import TourTip from '../../components/tour/TourTip';
import { errorMessage } from '../../types/common';
import { Skeleton } from '../../ui/skeletons/Skeleton';
import { KeyboardAvoidingView } from '../../ui/layout/KeyboardAvoidingView';
import ChainDoor from '../../components/builtMeal/ChainDoor';
import { doorFor } from '../../lib/builtMeal/findChain';
import { refreshMenus, useKeptMenus } from '../../lib/builtMeal/keptMenus';
import type { BuiltMeal, Menu, Usual } from '../../lib/builtMeal/types';
import { usualFood } from '../../utils/log/builtMealSave';

// PLAN-SWAPS-M: the tab's navigation (R7) and the app's query cache (R4) where there are any (FoodDayView's pattern);
// none outside a navigator or a query provider (a test, a render harness).
const NONE = React.createContext<unknown>(undefined);
const contextOf = (c: unknown) => (c as React.Context<unknown> | undefined) ?? NONE;

export default function LogScreen({ onSaved, suspended = false, editEntry, onEditEntry }: {
  onSaved?: () => void; suspended?: boolean;
  /** BOWL-PHONE: a line of the day whose edit sheet opens once; `onEditEntry` takes the wish away. */
  editEntry?: string; onEditEntry?: () => void;
}) {
  const theme = useTheme();
  const { semanticColors: colors } = theme;
  const styles = useMemo(() => makeStyles(colors), [colors]);
  // FOODEDIT-C-M: the shared parts inside the older log and the edit sheet read these. On the light page and the sheet
  // the small grey words are graphite (owner #168-13); on the forest masthead every word is light and the dot is gold.
  const onPaper = useMemo(() => ({ ...theme, semanticColors: { ...colors, textMuted: palette.graphite } }), [theme, colors]);
  const onForest = useMemo(() => ({
    ...theme,
    semanticColors: { ...colors, textPrimary: colors.textOnAccent, textMuted: colors.textOnMastheadMuted, accent: gold[300], border: colors.data.frameOnDark },
  }), [theme, colors]);
  // The day's two chevrons are as light as the Food day's own.
  const onForestDay = useMemo(() => ({ ...onForest, semanticColors: { ...onForest.semanticColors, textMuted: colors.textOnAccent } }), [onForest, colors]);
  const portion = useMemo(() => portionStyles(onPaper.semanticColors), [onPaper]);
  const { width: windowWidth, fontScale: windowFontScale } = useWindowDimensions();
  const insets = useScreenInsets();
  const currentUser = useCurrentUser();
  const network = useNetworkStatus();
  const online = isEffectivelyOnline(network);
  const macroTargets = useMacroTargets();
  // Lighter start for never-trackers: calories and protein only until the
  // server's simple_until passes. 'full' when the backend sends nothing.
  const macroMode = useMacroDisplayMode(currentUser?.id ?? null);

  const {
    selectedDate,
    selectedOn,
    foodLogs,
    dailyTotals,
    waterOz,
    waterEntries,
    hasLoadedDay,
    carbsFatOptional,
    isLoading,
    loadError,
    setSelectedDate,
    loadDayData,
    refreshShownDay,
    logWater,
    addWaterAgain,
    removeWaterEntry,
    removeFoodLogLocally,
    queuedFoods,
    queuedWaterWeight,
  } = useClientStore();

  const pendingFoods = usePendingFoodLogCount();
  const { recentFoods, addLogged, frequentFoods, lastMeals, browseUnavailable, browseLoading, loadBrowseFoods } = useFoodBrowse(
    currentUser?.id,
    selectedDate,
    pendingFoods > 0,
  );

  // BOWL-PHONE: the restaurant menus and usual meals kept on this phone, asked for again with every opening of the page
  // or its sheet that has a signal. None on a server without them, and then nothing of the builder shows.
  const kept = useKeptMenus(currentUser?.id);
  useEffect(() => { if (currentUser?.id && online) void refreshMenus(currentUser.id); }, [currentUser?.id, online]);

  const [modalVisible, setModalVisible] = useState(false);
  const [activeMealType, setActiveMealType] = useState<MealType>('breakfast');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[]>([]);
  const [recentTab, setRecentTab] = useState<BrowseTab>('recent');
  // KITCHEN-DOOR-M (R6, D5, D7): the saved meal being added, and why the last tap added nothing.
  const [savingMealId, setSavingMealId] = useState<string | null>(null);
  const [savedFailure, setSavedFailure] = useState<SavedMealFailure | null>(null);
  const savedSending = useRef(false);
  const [manualMode, setManualMode] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [removingWaterId, setRemovingWaterId] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [didYouMean, setDidYouMean] = useState<SearchResult[]>([]);
  // FOOD-SEARCH-M (W6): the words the server says it searched instead; until FOOD-SEARCH-FIX-BE's CONTRACT names the
  // field, the stand-in corrected_query. Today's server sends none.
  const [correctedQuery, setCorrectedQuery] = useState<string | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [showSlowMessage, setShowSlowMessage] = useState(false);

  // F-2: inline edit-log modal state. Keeps the edit UX a single tap
  // away from the entry row without dragging in another component, and
  // works on iOS + Android (Alert.prompt is iOS-only).
  const [editLog, setEditLog] = useState<FoodLog | null>(null);
  const [editQty, setEditQty] = useState<string>('');
  const [editUnit, setEditUnit] = useState<string>('');
  const [editSaving, setEditSaving] = useState(false);
  const [editMealType, setEditMealType] = useState<MealType>('breakfast');
  const [foodSaving, setFoodSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState<string | null>(null);
  const [addedFoodName, setAddedFoodName] = useState<string | null>(null);
  // LEFT-CLIENT (#CABO-E70): "... added to Breakfast." is about the food just logged. The next log, another day and leaving
  // the page take it away. It is read out once: Android reads the live line, iOS has no live region and is told.
  // USUAL-AGAIN: a meal logged again with one tap says so at the foot of the page, with its Undo; the line goes as that one does.
  const [again, setAgain] = useState<{ text: string; foods: LoggedFood[]; day: string; mealType: MealType; failed?: true } | null>(null);
  const againOver = useCallback(() => setAgain(null), []);
  const nothingSaid = () => { setSavedMessage(null); setAgain(null); };
  // Set at the tap itself: more taps can come before the page is drawn again.
  const sending = useRef(false);
  const startSaving = () => { nothingSaid(); setFoodSaving(true); };
  const sayAdded = (line: string) => {
    setSavedMessage(line);
    if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(line);
  };

  // Quantity modal state
  const [selectedFood, setSelectedFood] = useState<SearchResult | null>(null);
  const [quantityModalVisible, setQuantityModalVisible] = useState(false);
  const [quantityInput, setQuantityInput] = useState('1');
  const [selectedUnit, setSelectedUnit] = useState('serving');
  // GOAL-930-M (C2 C_error): on the Style C day a failed save from the portion sheet shows in the sheet, with the
  // action to repeat. It belongs to this portion: it goes when the sheet closes or another food is chosen.
  const [saveFailure, setSaveFailure] = useState<{ title: string; message: string; retry: 'confirm' | 'addAnother' } | null>(null);
  useEffect(() => setSaveFailure(null), [quantityModalVisible, selectedFood]);

  // NL parse hints from the most recent /foods/search response. When the
  // backend parses "6oz chicken breast" it returns parsed_quantity=6 and
  // parsed_unit='oz' at the top level; we pre-fill the picker so the user
  // doesn't have to re-enter what they already typed.
  const [parsedQuantity, setParsedQuantity] = useState<number | null>(null);
  const [parsedUnit, setParsedUnit] = useState<string | null>(null);

  // Manual entry fields
  const [manualFields, setManualFields] = useState<ManualFields>({
    foodName: '',
    calories: '',
    protein: '',
    carbs: '',
    fat: '',
    quantity: '1',
    unit: 'serving',
  });

  const searchTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  const searchRequest = useRef(0);
  // FOOD-DAY-STYLEC-M (C_portion, C2-S-33): "Log food" closes the add sheet; "Add another food" keeps it open.
  // 'classic' (switch off) is main's: open after an online save, closed after an offline one. FIX-930R1
  // (LS-930 B3): the online and offline saves both read this one choice, so Add another stays open offline too.
  const addSheetAfterLog = useRef<'close' | 'keep' | 'classic'>('classic');

  // Show "Searching 1M+ foods..." after 3 seconds of searching
  useEffect(() => {
    if (searching) {
      const timer = setTimeout(() => setShowSlowMessage(true), 3000);
      return () => clearTimeout(timer);
    } else {
      setShowSlowMessage(false);
    }
  }, [searching]);

  useEffect(() => {
    if (currentUser) {
      loadDayData(currentUser.id);
    }
  }, [currentUser?.id]);

  // FOOD-1-M R2: the day a new log goes to (utils/logDay). A Food tab left on today past midnight
  // moves to the new today, when the app comes back and again at the tap, before it takes the log.
  const takeLogDay = () => {
    const day = dayForNewLog({ selectedDate, selectedOn });
    if (day !== selectedDate && currentUser) {
      nothingSaid();
      void loadDayData(currentUser.id, day);
    }
    return day;
  };
  const takeLogDayRef = useRef(takeLogDay);
  takeLogDayRef.current = takeLogDay;
  // FOOD-DAY-ONE-M (LO C4): a page left on today and not touched moves to the new today with the minute clock of the day, not under
  // an open sheet or a save (their tap takes the day by the same rule). A day the client chose stays.
  const moveOn = () => {
    if (!modalVisible && !editLog && !partOf && !foodSaving && !editSaving) takeLogDay();
  };
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') takeLogDayRef.current();
    });
    return () => sub.remove();
  }, []);

  const handleDateChange = (date: string) => {
    nothingSaid();
    setSelectedDate(date);
    if (currentUser) {
      loadDayData(currentUser.id, date);
    }
  };

  const resetManualFields = () =>
    setManualFields({
      foodName: '',
      calories: '',
      protein: '',
      carbs: '',
      fat: '',
      quantity: '1',
      unit: 'serving',
    });

  // FOODLINK: what this sheet's foods are logged for (the Food tab's "Something else"); every open resets it.
  const [sheetLink, setSheetLink] = useState<PlanLink | undefined>(undefined);
  // UI-3d: only the Food tab's Extras "Add" (no link) lets the client switch the meal in the sheet.
  const [mealChoice, setMealChoice] = useState(false);
  // FOOD-C2-MATCH-M: this open of the sheet starts at its photo choice (the first day's "Photo of a meal").
  const [photoFirst, setPhotoFirst] = useState(false);
  // PLAN-SWAPS-M (R4): the plan meal a "Something else" was opened for, read from the Food day's own plan and coach
  // answers in the cache (the same keys as FoodDayView's two reads) without asking the server: the sheet adds no request.
  const cache = React.useContext(contextOf(ReactQuery.QueryClientContext)) as ReactQuery.QueryClient | undefined;
  const sheetPlanSlot = sheetLink?.planSlotId
    ? findPlanSlot(cache?.getQueryData<ClientTodayResponse>(['meal-plan', 'today', selectedDate]), sheetLink.planSlotId)?.slot : undefined;
  const planSheet = sheetPlanSlot
    ? somethingElseSheet(sheetPlanSlot, firstName(cache?.getQueryData<{ name?: string }>(['clients', 'me', 'coach'])?.name)) : undefined;
  const navigation = React.useContext(contextOf(Navigation.NavigationContext)) as {
    navigate: (name: string, params?: object) => void; setParams?: (params: object) => void;
    addListener?: (event: 'blur' | 'focus', heard: () => void) => () => void;
  } | undefined;
  // Also on the way back: a food may have been saved after the client left.
  useEffect(() => {
    const off = (['blur', 'focus'] as const).map((event) => navigation?.addListener?.(event, nothingSaid));
    return () => off.forEach((stop) => stop?.());
  }, [navigation]);
  // HOME-NEXT-STEP: the meal Home's button asked for; FoodDayView takes it once.
  const askedMeal = (React.useContext(contextOf(Navigation.NavigationRouteContext)) as { params?: { meal?: MealType } } | undefined)?.params?.meal;
  // FOOD-PAGES-WEEK-ONE-M (part 1): the sheet opens on the foods. The search box takes the keyboard by itself only when the
  // sheet stands, its foods have answered and there is nothing to choose, or at once for a client who came in through the
  // first day's "Search foods..."; once, and never when the client has touched the sheet.
  const searchBox = useRef<TextInput>(null);
  const pageArea = useRef<ScrollView>(null);
  const sheet = useRef({ stands: false, wants: false, touched: false });
  const hasSwaps = useRef(false);
  hasSwaps.current = !!planSheet?.swaps.length;
  const keyboardIfWanted = () => {
    const { stands, wants, touched } = sheet.current;
    if (!stands || !wants || touched || hasSwaps.current) return;
    sheet.current.touched = true;
    searchBox.current?.focus();
  };
  // FIX-930R2 (LS-930R2 B2): `manual` opens the same sheet on its manual entry form (the first day's Enter manually);
  // its Back still returns to search, and every other open starts on search.
  const openAddFood = useCallback(async (mealType: MealType, link?: PlanLink, choose = false, manual = false, search = false, photo = false) => {
    // The photo choice stands over the sheet, so the keyboard does not come up by itself under it.
    const opened = { stands: false, wants: search, touched: photo };
    sheet.current = opened;
    setSheetLink(link);
    setMealChoice(choose);
    setPhotoFirst(photo);
    searchRequest.current += 1;
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    setSearching(false);
    setParsedQuantity(null);
    setParsedUnit(null);
    setActiveMealType(mealType);
    setSearchQuery('');
    setSearchResults([]);
    setDidYouMean([]);
    setCorrectedQuery(null);
    setSearchError(null);
    setManualMode(manual);
    setRecentTab('recent');
    setSavedFailure(null);
    setAddedFoodName(null);
    resetManualFields();
    setModalVisible(true);
    if (currentUser?.id && online) void refreshMenus(currentUser.id);
    // One parallel fetch fills Recent, Frequent and the repeat-meal card.
    if (await loadBrowseFoods()) opened.wants = true;
    keyboardIfWanted();
  }, [loadBrowseFoods, currentUser?.id, online]);

  // Debounced food search via REST API
  const handleSearch = (query: string) => {
    const request = ++searchRequest.current;
    sheet.current.touched = true;
    setSearchQuery(query);
    // Foods already in the client's log show the moment they type; catalog
    // results are appended when the search returns.
    const logged = query.length >= 2 ? matchLoggedFoods(query, recentFoods, frequentFoods) : [];
    setSearchResults(logged);
    setParsedQuantity(null);
    setParsedUnit(null);
    setDidYouMean([]);
    setCorrectedQuery(null);
    setSearchError(null);
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (query.length < 2) {
      setSearching(false);
      return;
    }
    // OFFLINE-FOOD-M: no signal, no search: say so at once (the same words as a failed search) and
    // keep the matches from the foods kept on this phone.
    if (!online) {
      setSearching(false);
      setSearchError('Search unavailable. Check your connection.');
      return;
    }
    setSearching(true);
    searchTimeout.current = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await foodApi.search(query, 50);
        if (request !== searchRequest.current) return;
        const data = res.data;
        // Backend always returns { results, suggestions, did_you_mean }
        // Guard against legacy plain-array responses
        const results: RawFoodItem[] = Array.isArray(data)
          ? data
          : Array.isArray(data?.results)
          ? data.results
          : [];
        const suggestions: RawFoodItem[] = Array.isArray(data?.suggestions)
          ? data.suggestions
          : [];
        // NL parse hints from the quality-floor backend. Optional — old
        // backends just won't include them.
        const pq = typeof data?.parsed_quantity === 'number' ? data.parsed_quantity : null;
        const pu = typeof data?.parsed_unit === 'string' ? data.parsed_unit.toLowerCase() : null;
        setParsedQuantity(pq);
        setParsedUnit(pu);
        const corrected = typeof data?.corrected_query === 'string' ? data.corrected_query.trim() : '';
        setCorrectedQuery(corrected || null);

        const mapped = results.map(mapFoodItem);
        setSearchResults(mergeWithLoggedMatches(logged, mapped));

        if (mapped.length === 0 && logged.length === 0 && suggestions.length > 0) {
          setDidYouMean(suggestions.map(mapFoodItem));
        } else {
          setDidYouMean([]);
        }
      } catch (err) {
        if (request !== searchRequest.current) return;
        setSearchResults(logged);
        setDidYouMean([]);
        setSearchError('Search unavailable. Check your connection.');
      } finally {
        if (request === searchRequest.current) setSearching(false);
      }
    }, 600);
  };

  const handleSelectFood = (food: SearchResult) => {
    setAddedFoodName(null);
    setSelectedFood(food);
    const { quantity, unit } = firstPortion(food, parsedQuantity, parsedUnit);
    setQuantityInput(String(quantity));
    setSelectedUnit(unit);
    setQuantityModalVisible(true);
  };

  // Confirm log with quantity.
  // Behavior change (round 2): empty catches used to close the modal whether
  // or not the save succeeded. Now the modal stays open on failure and shows
  // an Alert with the real error message. When the device is offline we queue
  // the log to AsyncStorage and close cleanly with a confirmation.
  const handleConfirmLog = async () => {
    if (!currentUser || !selectedFood || foodSaving) return;
    const qty = parseQuantityInput(quantityInput);
    if (qty == null) {
      Alert.alert('Quantity required', 'Enter a number greater than zero before logging this food.');
      return;
    }
    const multiplier = quantityMultiplier(selectedFood, qty, selectedUnit);
    const day = takeLogDay();
    const args = {
      food: selectedFood,
      date: day,
      mealType: activeMealType,
      multiplier,
      originalQuantity: qty,
      originalUnit: selectedUnit,
      link: sheetLink,
    };
    // GOAL-930-M: the tap that started this save, for the failure below; a new try clears the last one's card.
    const tap = addSheetAfterLog.current;
    const failed = (title: string, message: string) => (tap === 'classic' ? Alert.alert(title, message)
      : setSaveFailure({ title, message, retry: tap === 'keep' ? 'addAnother' : 'confirm' }));
    // FOOD-PAGES-WEEK-ONE-M (part 3): after "Add another food" the next food starts on Recent with an empty box. The food
    // just logged stands at the top there, at the portion logged; what the words asked for does not stay with it.
    const startAfresh = () => {
      addLogged({ ...selectedFood, last_quantity: qty, last_unit: selectedUnit, typed_servings: undefined });
      if (tap !== 'keep') return;
      setRecentTab('recent');
      clearSearch();
    };
    setSaveFailure(null);
    startSaving();

    if (!online) {
      try {
        await submitSearchLogOffline(args);
        void notifyPendingFoodLogs();
        setQuantityModalVisible(false);
        setSelectedFood(null);
        startAfresh();
        if (addSheetAfterLog.current !== 'keep') setModalVisible(false);
        Alert.alert(
          'Saved offline',
          `${selectedFood.name} will sync to your log when you reconnect.`,
        );
      } catch (err) {
        console.error('LogScreen: enqueue failed', err);
        failed("Couldn't save food", errorMessage(err, 'Keep this portion open and try saving again.'));
      } finally {
        setFoodSaving(false);
      }
      return;
    }

    try {
      await submitSearchLogOnline(args);
      await refreshShownDay(currentUser.id, day, true);
      // Phase 11 / Track 3: success haptic on food logged
      HapticService.success();
      // Psych Report #4: Analytics — meal_logged (search flow)
      track(AnalyticsEvents.MEAL_LOGGED, { meal_type: activeMealType, source: 'search' });
      setQuantityModalVisible(false);
      setSelectedFood(null);
      startAfresh();
      setAddedFoodName(selectedFood.name);
      sayAdded(`${selectedFood.name} added to ${MEAL_SECTIONS.find((s) => s.type === activeMealType)?.label}.`);
      onSaved?.();
      if (addSheetAfterLog.current === 'close') setModalVisible(false);
    } catch (err) {
      console.error('LogScreen: handleConfirmLog failed', err);
      // Phase 11 / Track 3: error haptic on failed API action
      HapticService.error();
      failed("Couldn't log food", errorMessage(err, 'This food was not added. Check the connection and try again.'));
    } finally {
      setFoodSaving(false);
    }
  };

  const handleManualLog = async () => {
    if (foodSaving) return;
    if (!currentUser || !manualFields.foodName.trim() || !manualFields.calories) {
      Alert.alert('Missing info', 'Enter at least a food name and calories.');
      return;
    }
    const day = takeLogDay();
    const args = { ...manualFields, date: day, mealType: activeMealType, link: sheetLink, carbsFatOptional };
    startSaving();

    if (!online) {
      try {
        const name = await submitManualLogOffline(args);
        void notifyPendingFoodLogs();
        setModalVisible(false);
        Alert.alert('Saved offline', `${name} will sync when you reconnect.`);
      } catch (err) {
        console.error('LogScreen: manual enqueue failed', err);
        Alert.alert("Couldn't save food", errorMessage(err, 'Keep these food details open and try saving again.'));
      } finally {
        setFoodSaving(false);
      }
      return;
    }

    try {
      await submitManualLogOnline(args);
      await refreshShownDay(currentUser.id, day, true);
      // Phase 11 / Track 3: success haptic on manual food logged
      HapticService.success();
      // Psych Report #4: Analytics — meal_logged (manual flow)
      track(AnalyticsEvents.MEAL_LOGGED, { meal_type: activeMealType, source: 'manual' });
      setModalVisible(false);
      sayAdded(`${manualFields.foodName.trim()} added to ${MEAL_SECTIONS.find((s) => s.type === activeMealType)?.label}.`);
      onSaved?.();
    } catch (err) {
      console.error('LogScreen: handleManualLog failed', err);
      // Phase 11 / Track 3: error haptic on failed API action
      HapticService.error();
      Alert.alert("Couldn't log food", errorMessage(err, 'These food details were not added. Check the connection and try again.'));
    } finally {
      setFoodSaving(false);
    }
  };

  const mealLabel = (type: MealType) => MEAL_SECTIONS.find((s) => s.type === type)?.label ?? 'Meal';
  const mealIsEmpty = !foodLogs.some((f) => f.mealType === activeMealType && countsInDay(f));
  const door = navigation ? doorFor(kept, searchQuery, activeMealType, mealIsEmpty) : null;
  // Offered only while this meal is still empty on the selected day, so a
  // second open of Add Food cannot add the same meal twice by accident.
  // FIX-931R2 (LS-931R2B B3): a refused food (shown, in no total) leaves the meal empty for Repeat.
  const lastMeal = mealIsEmpty ? lastMeals[activeMealType] ?? null : null;
  // BOWL-PHONE: "Your usual at ..." over it offers that very meal already.
  const repeatMeal = door?.kind === 'usual' && lastMeal?.entries.length === 1 && lastMeal.entries[0].foodItemId === door.usual.food_item_id ? null : lastMeal;
  const repeatMealDay = repeatMeal
    ? selectedDate === getTodayString() && repeatMeal.date === addDays(selectedDate, -1)
      ? 'yesterday'
      : new Date(`${repeatMeal.date}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    : '';
  const repeatMealTitle = repeatMeal
    ? `Repeat ${repeatMealDay}'s ${mealLabel(activeMealType).toLowerCase()}`
    : '';

  // Logs every food of the most recent earlier meal in this slot with the
  // same saved portions, so a repeated breakfast is two taps. The usual day
  // (UI-3) repeats its usual meal through the same path.
  const repeatMealTo = async (meal: PastMeal | null, mealType: MealType, link?: PlanLink) => {
    if (!currentUser || !meal || foodSaving || sending.current) return;
    sending.current = true;
    const target = mealLabel(mealType);
    const day = takeLogDay();
    const foods: LoggedFood[] = [];
    // OFFLINE-FOOD-M: no signal: each food goes to the offline queue with its own key.
    if (!online) {
      startSaving();
      let queued = 0;
      try {
        queued = await queuePastMeal(meal, day, mealType, link, foods);
        HapticService.success();
        setModalVisible(false);
        setAgain({ text: `Saved offline. ${queued} ${queued === 1 ? 'food' : 'foods'} added to ${target}.`, foods, day, mealType });
        onSaved?.();
      } catch (err) {
        console.error('LogScreen: repeat enqueue failed', err);
        HapticService.error();
        Alert.alert(
          queued > 0 ? 'Some foods were not added' : "Couldn't repeat this meal",
          `${queued} of ${meal.entries.length} foods added to ${target}. Not added: ${meal.entries.slice(queued).map((e) => e.name).join(', ')}. Check the connection, then add ${meal.entries.length - queued === 1 ? 'it' : 'them'} from Recent.`,
        );
      } finally {
        // The meal stands in its day before another tap is taken.
        await notifyPendingFoodLogs();
        setFoodSaving(false);
        sending.current = false;
      }
      return;
    }
    startSaving();
    try {
      const { added, failedNames } = await repeatPastMeal(meal, day, mealType, link, foods);
      await refreshShownDay(currentUser.id, day, added > 0);
      if (failedNames.length === 0) {
        HapticService.success();
        track(AnalyticsEvents.MEAL_LOGGED, { meal_type: mealType, source: 'repeat_meal' });
        setModalVisible(false);
        setAgain({ text: `${added} ${added === 1 ? 'food' : 'foods'} added to ${target}.`, foods, day, mealType });
        onSaved?.();
      } else {
        HapticService.error();
        Alert.alert(
          added > 0 ? 'Some foods were not added' : "Couldn't repeat this meal",
          `${added} of ${meal.entries.length} foods added to ${target}. Not added: ${failedNames.join(', ')}. Check the connection, then add ${failedNames.length === 1 ? 'it' : 'them'} from Recent.`,
        );
      }
    } finally {
      setFoodSaving(false);
      sending.current = false;
    }
  };
  const handleRepeatMeal = () => repeatMealTo(repeatMeal, activeMealType, sheetLink);

  // USUAL-AGAIN: takes what that tap logged out again, from the server or from this phone. What is still there can be tried again.
  const undoAgain = async () => {
    if (!currentUser || !again || sending.current) return;
    sending.current = true;
    const { foods, day, mealType } = again;
    startSaving();
    try {
      const left = await undoLogged(foods, day);
      if (online) await refreshShownDay(currentUser.id, day, left.length < foods.length);
      await notifyPendingFoodLogs();
      if (left.length > 0) HapticService.error();
      setAgain(left.length > 0
        ? { text: `That did not work. ${left.length === 1 ? '1 food is' : `${left.length} foods are`} still in ${mealLabel(mealType)}.`, foods: left, day, mealType, failed: true }
        : { text: `Removed from ${mealLabel(mealType)}.`, foods: [], day, mealType });
    } finally {
      setFoodSaving(false);
      sending.current = false;
    }
  };

  // KITCHEN-DOOR-M (R6): one tap adds every food of a saved meal to the sheet's meal and day, through the Kitchen's own
  // add step (one key per intended save, shared with the Kitchen's sheet). Online only, nothing queued (R7). The sheet
  // closes on an answer with entries only; every other answer keeps it open with its line (D7).
  const addSavedMealTo = async (meal: SavedMeal) => {
    if (!currentUser || foodSaving || savedSending.current) return;
    // FIX-KD-1 (B1, OPERATOR RULING 7232387348 item 2, KITCHEN-M's C1 class): one log per intent across a lost answer.
    // While a lost add of this saved meal keeps its key, its next send is that same save: the lost send's own day and
    // meal (held here, so Try again after midnight is the same save too, LO C1), else the meal keptAddMeal names for the
    // sheet's day (a close and reopen, or the Kitchen's own lost add). Never a new key for it until its answer is known.
    const lost = savedFailure?.outcome === 'lost' && savedFailure.meal.id === meal.id ? savedFailure : null;
    setSavedFailure(null);
    const day = lost?.day ?? takeLogDay();
    const mealType = lost?.mealType ?? keptAddMeal(meal.id, day) ?? activeMealType;
    if (!online) {
      HapticService.error();
      setSavedFailure({ meal, outcome: 'offline' });
      return;
    }
    savedSending.current = true;
    setSavingMealId(meal.id);
    startSaving();
    try {
      const outcome = await addSavedMeal(meal.id, day, mealType);
      if (outcome !== 'added') {
        HapticService.error();
        setSavedFailure({ meal, outcome, day, mealType });
        // KK-7 (the meal is gone) and KK-8b (its foods were removed): read her saved meals again.
        if (outcome === 'meal-gone' || outcome === 'empty') void cache?.invalidateQueries({ queryKey: SAVED_MEALS_KEY });
        return;
      }
      HapticService.success();
      track(AnalyticsEvents.MEAL_LOGGED, { meal_type: mealType, source: 'saved_meal' });
      // The day reads its new foods before the sheet closes (as Repeat does); every other reader of the day's log too.
      void cache?.invalidateQueries({ queryKey: ['food', 'log'] });
      await refreshShownDay(currentUser.id, day);
      onSaved?.();
      setModalVisible(false);
      sayAdded(`${meal.name} added to ${mealLabel(mealType)}.`);
    } finally {
      savedSending.current = false;
      setSavingMealId(null);
      setFoodSaving(false);
    }
  };
  // R8: the sheet closes, then the Kitchen opens over the Food day (RECIPES-FOOD-M: in Food's own stack).
  const savedPart: SavedPart = {
    mealType: activeMealType, onAdd: (meal) => void addSavedMealTo(meal), savingId: savingMealId, failure: savedFailure,
    // B1: the meal the row's next send goes to while its lost add keeps a key (the same read as the tap's, no side effect).
    heldMeal: (id) => (savedFailure?.outcome === 'lost' && savedFailure.meal.id === id ? savedFailure.mealType : undefined)
      ?? keptAddMeal(id, dayForNewLog({ selectedDate, selectedOn })),
    onOpenKitchen: navigation ? () => {
      if (foodSaving) return;
      setModalVisible(false);
      navigation.navigate('Kitchen');
    } : undefined,
  };

  // BOWL-PHONE: the sheet closes, then the builder opens over the Food day, as the Kitchen does. A photo it keeps goes along.
  const openBuilder = (menu: Menu, meal?: BuiltMeal) => {
    if (foodSaving) return;
    handOnMealPhoto();
    setModalVisible(false);
    navigation?.navigate('BuiltMeal', { chain: menu.key, date: takeLogDay(), mealType: activeMealType, link: sheetLink, meal });
  };
  // "Log it": the usual is a food of the client's own; one tap logs it as any food, offline too, and closes the sheet.
  const logUsual = async (usual: Usual) => {
    if (!currentUser || foodSaving || sending.current) return;
    sending.current = true;
    const day = takeLogDay();
    const args = {
      food: usualFood(usual), date: day, mealType: activeMealType, multiplier: 1, originalQuantity: 1, originalUnit: 'serving', link: sheetLink,
    };
    startSaving();
    try {
      if (!online) {
        const waits = await submitSearchLogOffline(args);
        await notifyPendingFoodLogs();
        HapticService.success();
        setModalVisible(false);
        setAgain({ text: `Saved offline. ${usual.name} added to ${mealLabel(activeMealType)}.`, foods: [waits], day, mealType: activeMealType });
        return;
      }
      const saved = await submitSearchLogOnline(args);
      await refreshShownDay(currentUser.id, day, true);
      HapticService.success();
      track(AnalyticsEvents.MEAL_LOGGED, { meal_type: activeMealType, source: 'usual_meal' });
      setAgain({ text: `${usual.name} added to ${mealLabel(activeMealType)}.`, foods: [saved], day, mealType: activeMealType });
      setModalVisible(false);
      onSaved?.();
    } catch (err) {
      console.error('LogScreen: usual meal log failed', err);
      HapticService.error();
      Alert.alert("Couldn't log food", errorMessage(err, 'This food was not added. Check the connection and try again.'));
    } finally {
      setFoodSaving(false);
      sending.current = false;
    }
  };

  // UI-3 "Ate it as planned": one tap logs the plan meal with LogPlannedMealButton's write (offline queue included).
  // MEAL-FOODS-EAT-M: `eaten` is a part of it, from the sheet of the meal's foods; the same write, under its own name and numbers.
  const [partOf, setPartOf] = useState<DaySlot | null>(null);
  const [partFailure, setPartFailure] = useState<string | null>(null);
  const logPlanned = async (slot: DaySlot, eaten: Eaten = slot) => {
    if (!currentUser || foodSaving) return;
    setPartFailure(null);
    const v = (x: number) => String(Math.round(x * 10) / 10);
    const day = takeLogDay();
    const args = {
      foodName: eaten.name, calories: v(eaten.kcal), protein: v(eaten.protein), carbs: v(eaten.carbs), fat: v(eaten.fat),
      quantity: '1', unit: 'serving', date: day, mealType: slot.mealType, link: { planSlotId: slot.key },
    };
    startSaving();
    try {
      if (!online) {
        const name = await submitManualLogOffline(args);
        void notifyPendingFoodLogs();
        HapticService.success();
        setPartOf(null);
        Alert.alert('Saved offline', `${name} will sync when you reconnect.`);
        return;
      }
      await submitManualLogOnline(args);
      await refreshShownDay(currentUser.id, day, true);
      HapticService.success();
      track(AnalyticsEvents.MEAL_LOGGED, { meal_type: slot.mealType, source: 'meal_plan' });
      sayAdded(`${eaten.name} added to ${mealLabel(slot.mealType)}.`);
      setPartOf(null);
      onSaved?.();
    } catch (err) {
      console.error('LogScreen: plan meal log failed', err);
      HapticService.error();
      const why = errorMessage(err, 'This food was not added. Check the connection and try again.');
      if (partOf) setPartFailure(why);
      else Alert.alert("Couldn't log food", why);
    } finally {
      setFoodSaving(false);
    }
  };

  // F-2: open the inline edit modal for a logged entry, pre-filled with
  // whichever (originalQuantity, originalUnit) pair the backend sent back,
  // falling back to the multiplier when the row is a legacy one without
  // the original_* columns persisted.
  const handleEditFood = (log: FoodLog) => {
    // OFFLINE-FOOD-M: a food saved offline is not on the server yet; its one action is Remove.
    if (log.offline) {
      handleDeleteFood(log);
      return;
    }
    // BOWL-PHONE: a meal built at a counter opens its parts. Without a signal, or without its menu, it is a food as any.
    const chain = log.foodItem?.built_at;
    if (chain && log.foodItemId && online && navigation && kept.menus[chain]) {
      navigation.navigate('BuiltMeal', { chain, date: selectedDate, mealType: log.mealType, entry: { id: log.id, foodItemId: log.foodItemId } });
      return;
    }
    openEditSheet(log);
  };

  const openEditSheet = (log: FoodLog) => {
    setEditLog(log);
    const portion = initialEditPortion(log);
    setEditQty(String(portion.quantity));
    setEditUnit(portion.unit);
    setEditMealType(log.mealType);
  };

  useEffect(() => {
    if (!editEntry) return;
    onEditEntry?.();
    const line = foodLogs.find((l) => l.id === editEntry);
    if (line) openEditSheet(line);
  }, [editEntry]);

  const handleEditCancel = () => {
    if (editSaving) return;
    setEditLog(null);
    setEditQty('');
    setEditUnit('');
  };

  const handleEditSave = async () => {
    if (!editLog || !currentUser || editSaving) return;
    const parsed = parseQuantityInput(editQty);
    if (!parsed || parsed <= 0) {
      Alert.alert('Invalid quantity', 'Enter a number greater than zero.');
      return;
    }
    setEditSaving(true);
    try {
      const multiplier = editPortionMultiplier(editLog, parsed, editUnit);
      await logApi.updateEntry(editLog.id, {
        quantity_multiplier: multiplier,
        original_quantity: parsed,
        original_unit: editUnit,
        meal_type: editMealType,
      });
      setEditLog(null);
      setEditQty('');
      setEditUnit('');
      await refreshShownDay(currentUser.id, selectedDate, true);
    } catch (err) {
      console.error('LogScreen: handleEditSave failed', err);
      Alert.alert(
        "Couldn't update food",
        errorMessage(err, 'The entry was not changed. Keep this edit open and try again.'),
      );
    } finally {
      setEditSaving(false);
    }
  };

  const handleDeleteFood = async (log: FoodLog) => {
    if (!currentUser) return;
    Alert.alert('Delete food', `Remove ${log.foodName}?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          setEditLog(null);
          // OFFLINE-FOOD-M: a food saved offline (waiting or refused) leaves this phone's queue.
          if (log.offline) {
            removeFoodLogLocally(log.id);
            await dropQueued(log.id).catch((err) => console.error('LogScreen: drop queued food failed', err));
            void notifyPendingFoodLogs();
            return;
          }
          // The row and the day's totals update at once; the reload below
          // brings the entry back if the server did not delete it.
          removeFoodLogLocally(log.id);
          const session = sessionGeneration();
          let removed = false;
          try {
            await logApi.deleteEntry(log.id);
            removed = true;
          } catch (err) {
            console.error('LogScreen: handleDeleteFood failed', err);
            Alert.alert("Couldn't remove food", errorMessage(err, `${log.foodName} is still in the log. Check the connection and try again.`));
            // FOOD-DAY-ONE-M (B1): back in its day now, not only once the reload has an answer, so its meal is not offered again.
            // Not after a sign-out: the day on this phone may be the next person's.
            if (sessionGeneration() === session) countAnswered([log]);
          }
          // FIX-MPF-1 (B1 a): the day's other readers re-read only after a Remove the server took.
          refreshShownDay(currentUser.id, selectedDate, removed);
        },
      },
    ]);
  };

  const handleAddWater = (oz: number) => {
    if (currentUser) {
      // OFFLINE-WATER-WEIGHT-M: with no signal the glass waits in the phone's queue (the send decision food uses).
      if (online) logWater(currentUser.id, '', oz);
      else logWater(currentUser.id, '', oz, false);
    }
  };

  const handleRemoveWater = (entry: ShownWaterEntry) => {
    if (!currentUser || removingWaterId) return;
    // OFFLINE-WATER-WEIGHT-M: a glass saved offline is only on this phone; Remove takes it off with no server call.
    Alert.alert('Remove water entry?', entry.offline ? 'This entry will be removed from this phone.' : "This entry will be removed from this day's water total.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          setRemovingWaterId(entry.id);
          try {
            await removeWaterEntry(entry.id);
          } catch {
            Alert.alert("Couldn't remove water", 'The water entry could not be removed. Check the connection and try again.');
          } finally {
            setRemovingWaterId(null);
          }
        },
      },
    ]);
  };

  const getMealLogs = (mealType: MealType) =>
    foodLogs.filter((f) => f.mealType === mealType);

  // OFFLINE-FOOD-M: a food the server refused shows, marked, and is in no total.
  const getMealCalories = (mealType: MealType) =>
    getMealLogs(mealType).filter(countsInDay).reduce((sum, f) => sum + f.calories, 0);
  // OFFLINE-FOOD-M: waiting foods already in this day's list and totals, and the rest (another day,
  // a day not read yet, or a food queued by an older build with no name kept).
  const queuedIds = new Set((queuedFoods ?? []).filter((q) => !q.parkedAt).map((q) => q.id));
  const pendingInDay = featureFlags.offlineFoodInDay
    ? foodLogs.filter((f) => f.offline === 'waiting' && queuedIds.has(f.id)).length
    : 0;
  const pendingElsewhere = Math.max(0, pendingFoods - pendingInDay);
  // OFFLINE-WATER-WEIGHT-M (M6): glasses saved offline that this day's water total does not count (the switch off, or
  // another day, or a day not read yet) get the same note as foods (C2-S-17).
  const waterShownIds = new Set((waterEntries ?? []).map((e) => e.id));
  const waterElsewhere = (queuedWaterWeight ?? []).filter((q) => q.kind === 'water' && !q.parkedAt && !waterShownIds.has(q.id)).length;

  const remaining = macroTargets ? macroTargets.calories - dailyTotals.calories : null;
  const showDayLoading = !hasLoadedDay && (isLoading || !loadError);
  // UI-3 / FOOD-DAY-STYLEC-M: behind featureFlags.foodPlanChecklist the day shows as the C2 Style C coach's page.
  const styleCDay = featureFlags.foodPlanChecklist;

  const onRefresh = useCallback(async () => {
    if (!currentUser) return;
    setRefreshing(true);
    // Pull-to-refresh also sends foods saved offline (never rejects).
    if (online) await syncFoodLogQueue();
    await refreshShownDay(currentUser.id, selectedDate);
    setRefreshing(false);
  }, [currentUser?.id, selectedDate, online]);

  // LAST-MENDS-2: "Try again" under a glass that was not saved adds that glass; under a day that was not read it reads the day.
  const tryAgain = async () => {
    if (!currentUser || !isWaterNotSaved(loadError)) return onRefresh();
    setRefreshing(true);
    await addWaterAgain(currentUser.id, online);
    setRefreshing(false);
  };

  const clearSearch = () => {
    handleSearch('');
  };

  const onManualFieldChange = (field: keyof ManualFields, value: string) =>
    setManualFields((prev) => ({ ...prev, [field]: value }));

  // FOODEDIT-C-M: the edit sheet is laid out by the portion sheet's own rules (C2 C_portion; portionFit).
  const textScale = windowFontScale || 1;
  const editRoom = sheetRoom(windowWidth);
  const editUnits = editLog ? [...editUnitsFor(editLog)].sort((a, b) => PORTION_UNIT_ORDER.indexOf(a) - PORTION_UNIT_ORDER.indexOf(b)) : [];
  const editName = editLog?.foodName || 'Edit entry';
  const editTitle = fitTitle(editName, editRoom, textScale, typography.h1.letterSpacing);
  const editTabs = fitUnitTabs(editUnits, editRoom, textScale);
  const editAmount = parseQuantityInput(editQty);
  // As wide as its digits, beside its unit; an amount too long for the row is drawn smaller, never cut.
  const digitsWidth = Math.max(1, editQty.length) * 28 * Math.min(textScale, 1.3) + 12;
  const amountFit = Math.min(1, (editRoom - 6 - Math.min(editRoom * 0.4, editUnit.length * 9 * textScale)) / digitsWidth);
  const editNumbers = editLog ? portionNumbers(editLog, editAmount, editUnit) : null;
  const editInUnit = useUnitChange(editLog, (amount, from, to) => {
    try {
      return editLog && amountIn(editLog.foodItem, amount, from, to, (n, unit) => editPortionMultiplier(editLog, n, unit));
    } catch {
      return null;
    }
  });
  // What a plate is added to: today's target and the day's foods. Known only of a day that was read, with a target.
  const dayBefore = useMemo(() => (hasLoadedDay && macroTargets && macroTargets.calories > 0
    ? { target: macroTargets, eaten: eatenOf(foodLogs.filter(countsInDay), dailyTotals) } : null), [hasLoadedDay, macroTargets, foodLogs, dailyTotals]);

  // FOOD-DAY-ONE-M (LS N1): a day that was not read shows no totals, so its notes name none.
  const [andTotals, orTotals] = hasLoadedDay ? [' and its totals', ' or its totals'] : ['', ''];
  const notesNode = (
    <>
      {/* Not in the first frame, before the account is known. */}
      {currentUser ? <TourTip id="food" page={pageArea} style={{ marginBottom: 20 }} /> : null}
      {pendingElsewhere > 0 ? (
        <Note accessibilityLiveRegion="polite" testID="log-offline-pending">
          {pendingElsewhere === 1
            ? `1 food saved offline is not in this log${orTotals} yet. ${online ? 'Pull down to sync it now.' : 'It syncs when the connection returns.'}`
            : `${pendingElsewhere} foods saved offline are not in this log${orTotals} yet. ${online ? 'Pull down to sync them now.' : 'They sync when the connection returns.'}`}
        </Note>
      ) : pendingInDay > 0 ? (
        // OFFLINE-FOOD-M W1 (proposed words, behind featureFlags.offlineFoodInDay; waits on the owner).
        <Note accessibilityLiveRegion="polite" testID="log-offline-pending-in-day">
          {pendingInDay === 1
            ? `1 food saved offline is in this log${andTotals}. ${online ? 'Pull down to sync it now.' : 'It syncs when the connection returns.'}`
            : `${pendingInDay} foods saved offline are in this log${andTotals}. ${online ? 'Pull down to sync them now.' : 'They sync when the connection returns.'}`}
        </Note>
      ) : null}
      {waterElsewhere > 0 ? (
        <Note accessibilityLiveRegion="polite" testID="log-offline-pending-water">
          {waterElsewhere === 1
            ? `1 water entry saved offline is not in this log${orTotals} yet. ${online ? 'Pull down to sync it now.' : 'It syncs when the connection returns.'}`
            : `${waterElsewhere} water entries saved offline are not in this log${orTotals} yet. ${online ? 'Pull down to sync them now.' : 'They sync when the connection returns.'}`}
        </Note>
      ) : null}
      {savedMessage ? (
        <Note style={styles.savedMessage} accessibilityLiveRegion="polite">{savedMessage}</Note>
      ) : null}
    </>
  );
  // The day could not be read, or something in it could not be saved: said first on the page, with the same re-read as a pull.
  const problem = loadError ? (
    <DayNotice message={loadError} onRetry={() => void tryAgain()} busy={isLoading || refreshing} testID="log-day-data-error" />
  ) : null;
  const summary = (part?: 'hero' | 'macros') => (
    <DailySummaryBar dailyTotals={dailyTotals} remaining={remaining} targets={macroTargets} mode={macroMode} part={part} notKnown={notKnownIn(foodLogs)} />
  );
  // RECIPES-FOOD-M (owner #CABO-E34): Recipes and the Prep guide, under every day that has been read or could not be read. While a
  // day loads they wait and come with it, so they never stand somewhere first and move.
  const menu = navigation ? <FoodDayMenu navigation={navigation} profile={currentUser?.profile} /> : null;
  const water = { currentOz: waterOz, onAdd: handleAddWater, entries: waterEntries, onRemove: handleRemoveWater, removingId: removingWaterId };

  return (
    <>
      <Screen
        // FOOD-DAY-STYLEC-M: the Style C day's forest masthead runs to the top edge and owns the top inset.
        edges={styleCDay ? [] : ['top']}
        scrollRef={pageArea}
        testID="log-screen"
        contentStyle={styles.content}
        // FOODEDIT-C-M: with the switch off the page owns its top inset; that strip is the masthead's forest too.
        header={styleCDay ? undefined : <View style={[styles.topForest, { height: insets.top + layout.statusBarGap }]} />}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            // Every state of this page opens on forest, so the iOS spinner takes the light ink, as the meal plan's does.
            tintColor={colors.textOnAccent}
            colors={[colors.accent]}
          />
        }
      >
        <View style={[styles.overscroll, { height: 1000 + insets.top + layout.statusBarGap }]} pointerEvents="none" importantForAccessibility="no" accessibilityElementsHidden />
        {/* UI-3: behind featureFlags.foodPlanChecklist the day's plan checklist shows first; with no plan, this Food log. */}
        <FoodDayGate
          on={styleCDay}
          known={!!currentUser}
          coached={!!currentUser?.coach_id}
          selectedDate={selectedDate}
          foodLogs={foodLogs}
          eaten={{ calories: dailyTotals.calories, protein: dailyTotals.protein }}
          targets={macroTargets ? { calories: macroTargets.calories, protein: macroTargets.protein } : null}
          totals={{ carbs: dailyTotals.carbs, fat: dailyTotals.fat, targets: macroTargets ? { carbs: macroTargets.carbs, fat: macroTargets.fat } : null, mode: macroMode, notKnown: notKnownIn(foodLogs) }}
          ready={hasLoadedDay}
          problem={problem}
          dayLoading={showDayLoading}
          saving={foodSaving}
          notes={notesNode}
          // LS C2: a glass that was not saved is said at the row too; the message may stand above the top of the screen.
          water={<WaterRow {...water} notSaved={isWaterNotSaved(loadError)} today={selectedDate === getTodayString()} />}
          onDateChange={handleDateChange}
          onMinute={selectedDate === selectedOn ? moveOn : undefined}
          onLogPlanned={(slot) => void logPlanned(slot)}
          onPartOf={(slot) => { setPartFailure(null); setPartOf(slot); }}
          onRepeat={(slot) => void repeatMealTo(slot.usual?.meal ?? null, slot.mealType, { fillsUsualMeal: true })}
          // `manual` false, not left out, is the first day's "Search foods..." (log/day/FirstDay).
          onSomethingElse={(meal, link, manual) => void openAddFood(meal, link, !link, manual, manual === false)}
          onPhotoOfMeal={mealPhotoOffered() ? (meal) => void openAddFood(meal, undefined, true, false, false, true) : undefined}
          onEditFood={handleEditFood}
          onOpenPlanMeal={navigation ? (slotId) => navigation.navigate('PlanMeal', planMealParams(selectedDate, slotId)) : undefined}
          menu={menu}
          askedMeal={askedMeal}
          onAsked={() => { navigation?.setParams?.({ meal: undefined }); pageArea.current?.scrollTo({ y: 0, animated: false }); }}
        >
            {/* FOODEDIT-C-M: the older food log (the switch off) on the Food day's forest masthead and paper page (C2 C_day,
                C_error, C_offline): the same parts in the same order. While the day has an error, its numbers stay under it. */}
            <FoodDayFrame
              eyebrow="Food log"
              testID="food-log"
              masthead={
                <>
                  <ThemeContext.Provider value={onForestDay}>
                    <View style={styles.mastDay}>
                      <DaySelector selectedDate={selectedDate} onDateChange={handleDateChange} />
                    </View>
                  </ThemeContext.Provider>
                  <ThemeContext.Provider value={onForest}>
                    {hasLoadedDay && !loadError ? summary('hero') : null}
                  </ThemeContext.Provider>
                </>
              }
            >
                <ThemeContext.Provider value={onPaper}>
        {problem}

        {hasLoadedDay ? summary(loadError ? undefined : 'macros') : null}
        {notesNode}

        {showDayLoading ? (
          // Meal-shaped placeholders on the page gutter (no zero totals, no empty-meal claims).
          <View testID="log-day-loading" accessibilityLabel="Loading" accessibilityLiveRegion="polite">
            <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              {MEAL_SECTIONS.map((section) => (
                <View key={section.type} style={styles.skeletonSection}>
                  <Skeleton width="38%" height={22} borderRadius={radius.control} />
                  <Skeleton width="72%" height={14} borderRadius={radius.control} />
                  <Skeleton width="48%" height={14} borderRadius={radius.control} />
                </View>
              ))}
            </View>
          </View>
        ) : (
          <>
            {hasLoadedDay && foodLogs.length === 0 ? (
              <Note>No foods logged for this day. Add food to a meal below.</Note>
            ) : null}
            {foodLogs.length > 0 ? (
              <Note testID="log-edit-hint">Tap a food to edit, move or delete it.</Note>
            ) : null}
            {MEAL_SECTIONS.map((section, i) => (
              <MealSectionCard
                key={section.type}
                label={section.label}
                icon={section.icon}
                mealType={section.type}
                logs={getMealLogs(section.type)}
                mealCalories={getMealCalories(section.type)}
                onAddPress={openAddFood}
                onDeletePress={handleDeleteFood}
                onEditPress={handleEditFood}
                macroMode={macroMode}
                tutorialTarget={i === 0}
              />
            ))}
            {hasLoadedDay ? <WaterTracker {...water} /> : null}
            {menu}
          </>
        )}
                </ThemeContext.Provider>
            </FoodDayFrame>
        </FoodDayGate>
      </Screen>
      {again ? <AgainLine text={again.text} failed={!!again.failed} onUndo={again.foods.length > 0 ? () => void undoAgain() : undefined} onOver={againOver} /> : null}

      <FoodSearchModal
        visible={modalVisible && !suspended}
        activeMealType={activeMealType}
        onMealChange={mealChoice ? setActiveMealType : undefined}
        // REFINE-968 (ruling 3): "Add at {time}" only when a save now files under today, by the save's own day rule.
        savesToday={() => dayForNewLog({ selectedDate, selectedOn }) === getTodayString()}
        planMeal={planSheet}
        addedFoodName={addedFoodName}
        onClose={() => {
          if (!foodSaving) {
            if (quantityModalVisible) {
              setQuantityModalVisible(false);
              setSelectedFood(null);
            } else {
              setModalVisible(false);
            }
          }
        }}
        searchQuery={searchQuery}
        onSearchChange={handleSearch}
        onClearSearch={clearSearch}
        onRetrySearch={() => handleSearch(searchQuery)}
        searching={searching}
        showSlowMessage={showSlowMessage}
        searchError={searchError}
        searchResults={searchResults}
        didYouMean={didYouMean}
        correctedQuery={correctedQuery}
        recentTab={recentTab}
        onRecentTabChange={(tab) => { sheet.current.touched = true; setSavedFailure(null); setRecentTab(tab); }}
        // R3: a plan meal's or a usual meal's Something else (a link) has no Saved meals tab.
        saved={sheetLink ? undefined : savedPart}
        underSearch={door ? (
          <ChainDoor
            door={door}
            day={selectedDate === getTodayString() ? dayBefore : null}
            saving={foodSaving}
            textSize={textScale}
            onBuild={openBuilder}
            onLogUsual={(usual) => void logUsual(usual)}
            onPart={handleSelectFood}
            onQuickAdd={() => setManualMode(true)}
          />
        ) : null}
        recentFoods={recentFoods}
        frequentFoods={frequentFoods}
        browseUnavailable={browseUnavailable}
        browseLoading={browseLoading}
        searchBox={searchBox}
        photoFirst={photoFirst}
        onShow={() => { sheet.current.stands = true; keyboardIfWanted(); setPhotoFirst(false); }}
        onTouched={() => { sheet.current.touched = true; }}
        onSelectFood={handleSelectFood}
        repeatMeal={repeatMeal}
        repeatMealTitle={repeatMealTitle}
        onRepeatMeal={handleRepeatMeal}
        manualMode={manualMode}
        onEnterManualMode={(name?: string) => {
          setManualMode(true);
          // FOOD-SEARCH-M (W5): "Not found? Enter manually" names the food with the typed words, after the open's reset
          // (openAddFood); only a string, never a press event.
          if (typeof name === 'string' && name.trim()) setManualFields((prev) => ({ ...prev, foodName: name.trim() }));
        }}
        onExitManualMode={() => setManualMode(false)}
        manualFields={manualFields}
        carbsFatOptional={carbsFatOptional}
        onManualFieldChange={onManualFieldChange}
        onManualLog={handleManualLog}
        saving={foodSaving}
        portionPicker={quantityModalVisible ? (
          <QuantityPickerContent
            inSheet
            mealLabel={planSheet?.label ?? MEAL_SECTIONS.find((s) => s.type === activeMealType)?.label}
            selectedFood={selectedFood}
            quantityInput={quantityInput}
            selectedUnit={selectedUnit}
            onQuantityChange={setQuantityInput}
            onUnitChange={(unit, quantity) => { setSelectedUnit(unit); setQuantityInput(quantity); }}
            onConfirm={() => { addSheetAfterLog.current = styleCDay ? 'close' : 'classic'; void handleConfirmLog(); }}
            saving={foodSaving}
            // What is left is known only of a day that was read (LO C3).
            day={styleCDay ? dayBefore : null}
            onAddAnother={styleCDay ? () => { addSheetAfterLog.current = 'keep'; void handleConfirmLog(); } : undefined}
            saveFailure={saveFailure}
            confirmLabel={saveFailure ? 'Try again' : undefined}
            onCancel={() => {
              setQuantityModalVisible(false);
              setSelectedFood(null);
            }}
          />
        ) : undefined}
      />

      {partOf ? (
        <PartOfMealSheet meal={partOf} foods={partOf.foods} saving={foodSaving} failure={partFailure} onClose={() => setPartOf(null)}
          onLog={(eaten) => void logPlanned(partOf, eaten)} />
      ) : null}

      {/* F-2: edit-log sheet. Inline so it works on iOS + Android without
          relying on Alert.prompt (iOS-only). Saves through the existing
          logApi.updateEntry endpoint and triggers refreshShownDay on success. */}
      <Modal
        visible={!!editLog}
        animationType="fade"
        transparent
        onRequestClose={handleEditCancel}
      >
        {/* FOODEDIT-C-M (C2 C_portion): the portion sheet's order and parts; the meal choice and the two quiet links sit
            where the saved meal's sheet has them. */}
        <ThemeContext.Provider value={onPaper}>
          <KeyboardAvoidingView
            style={styles.editModalBackdrop}
            testID="log-edit-backdrop"
          >
            <ScrollView
              testID="log-edit-sheet"
              style={styles.editModalCard}
              contentContainerStyle={[styles.editModalContent, { paddingBottom: footerBottomPadding(insets.bottom) }]}
              keyboardShouldPersistTaps="handled"
            >
              <SheetGrip />
              <Overline style={portion.mealLine}>Edit entry</Overline>
              <Text accessibilityRole="header" accessibilityLabel={editName} allowFontScaling={false}
                style={[portion.quantityFoodName, { fontSize: editTitle.fontSize, lineHeight: editTitle.lineHeight }]}>{editTitle.text}</Text>
              <View style={[portion.unitTabs, { columnGap: editTabs.gap, flexWrap: editTabs.wrap ? 'wrap' : 'nowrap',
                justifyContent: editTabs.spread ? 'space-between' : 'flex-start', marginHorizontal: -editTabs.bleed }]}>
                {editUnits.map((unit) => (
                  <HapticPressable
                    key={unit}
                    intent="light"
                    disableAnimation
                    accessibilityRole="button"
                    accessibilityLabel={`Edit unit ${unit}`}
                    accessibilityState={{ selected: editUnit === unit }}
                    disabled={editSaving}
                    onPress={() => { setEditUnit(unit); setEditQty(editInUnit(editQty, editUnit, unit)); }}
                    style={[portion.unitTab, styles.unitTab, { minWidth: editTabs.minWidth, paddingHorizontal: editTabs.padding }, editUnit === unit && portion.unitTabActive]}
                  >
                    <Text allowFontScaling={false} style={[portion.unitTabText, { fontSize: Math.min(15 * textScale, editTabs.fontSize) },
                      editUnit === unit && portion.unitTabTextActive]}>{unit}</Text>
                  </HapticPressable>
                ))}
              </View>
              <View style={portion.amountRow}>
                <TextInput
                  accessibilityLabel="Edit quantity"
                  value={editQty}
                  onChangeText={setEditQty}
                  keyboardType="decimal-pad"
                  selectTextOnFocus
                  maxFontSizeMultiplier={1.3}
                  style={[portion.quantityInput, { width: Math.ceil(digitsWidth * amountFit) }, amountFit < 1 && { fontSize: Math.floor(48 * amountFit) }]}
                />
                <Text style={[portion.amountUnit, styles.amountUnit]} importantForAccessibility="no" accessibilityElementsHidden>{editUnit}</Text>
              </View>
              <PortionRuler value={editAmount} unit={editUnit} label="Quantity" disabled={editSaving}
                onChange={(next) => setEditQty(String(next))} />
              {editNumbers ? <Text style={portion.summary} testID="log-edit-numbers">{editNumbers}</Text> : null}
              {editUnits.includes('serving') && servingGrams(editLog?.foodItem) != null
                ? <Text style={portion.summary}>{servingLine(editLog?.foodItem)}</Text> : null}
              <Overline style={styles.mealLabel}>Meal</Overline>
              <MealChoiceRow testID="log-edit-meals" value={editMealType} onChange={setEditMealType} disabled={editSaving} />
              <PrimaryButton
                label="Save changes"
                loading={editSaving}
                onPress={handleEditSave}
                testID="log-edit-save"
                style={styles.editSave}
              />
              <View style={styles.editLinks}>
                <TextLink label="Cancel" tone="accent" disabled={editSaving} onPress={handleEditCancel} />
                <TextLink
                  label="Delete entry"
                  tone="accent"
                  disabled={editSaving}
                  onPress={() => {
                    if (editLog) void handleDeleteFood(editLog);
                  }}
                />
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </ThemeContext.Provider>
      </Modal>
    </>
  );
}

/** A quiet line on the page it is drawn on: the Food day's muted grey there, graphite on the older log (FOODEDIT-C-M). */
function Note({ style, ...props }: TextProps) {
  const { semanticColors: sc } = useTheme();
  return <Text {...props} style={[noteStyle, { color: sc.textMuted }, style]} />;
}
const noteStyle = { ...typography.bodySmall, fontSize: 13, lineHeight: 19, marginBottom: 12 };

/**
 * FOODEDIT-C-M (C2 C_portion): the entry's own numbers at the amount in the sheet, in the portion sheet's sentence. The
 * amount becomes numbers by the same rule the save sends (editPortionMultiplier); an entry left as it is reads as the
 * log shows it. No line without an amount, or where that rule has no answer.
 */
function portionNumbers(log: FoodLog, amount: number | null, unit: string): string | null {
  const logged = log.quantityMultiplier ?? log.quantity;
  if (amount == null || !(logged > 0)) return null;
  let share: number;
  try {
    share = editPortionMultiplier(log, amount, unit) / logged;
  } catch {
    return null;
  }
  const at = (value: number) => (Number.isFinite(value * share) ? String(Math.round(value * share)) : '\u2014');
  return `${at(log.calories)}\u00A0kcal, ${at(log.protein)}\u00A0g protein, ${carbsFatWords(`${at(log.carbs)}\u00A0g`, `${at(log.fat)}\u00A0g`, log.notKnown)}.`;
}

const makeStyles = (colors: SemanticTokens) =>
  StyleSheet.create({
  content: {
    paddingBottom: layout.sectionGap * 2,
  },
  savedMessage: {
    color: colors.accentText,
  },
  skeletonSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: layout.sectionPadY,
    marginBottom: layout.sectionPadY,
    gap: 12,
  },
  // The day sits as close to what follows it as the Food day's title does (DaySelector's own space is a section's).
  mastDay: { marginBottom: 12 - layout.sectionGap },
  topForest: { position: 'absolute', top: 0, left: 0, right: 0, backgroundColor: colors.surface.forestBand },
  // Above the page (a pull or a bounce), and in the top inset FoodDayView leaves over the older log, the ground stays
  // the masthead's forest, never a cream line.
  overscroll: { position: 'absolute', left: -layout.gutter, right: -layout.gutter, top: -1000, backgroundColor: colors.surface.forestBand },
  editModalBackdrop: {
    flex: 1,
    backgroundColor: colors.overlay,
    justifyContent: 'flex-end',
  },
  editModalCard: {
    width: '100%',
    maxHeight: '90%',
    flexGrow: 0,
    backgroundColor: colors.bgPrimary,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  editModalContent: { paddingHorizontal: layout.gutter },
  // A portion described in words ("medium bowl") wraps inside its own tab.
  unitTab: { maxWidth: '100%' },
  amountUnit: { flexShrink: 1 },
  // The saved meal's sheet: the overline 22 pt under what is above it, 10 pt over the choice; 18 pt to the button.
  mealLabel: { fontFamily: 'Inter_600SemiBold', marginTop: 18, marginBottom: 10 },
  editSave: { marginTop: 18 },
  editLinks: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 28, marginTop: 4 },
  });
