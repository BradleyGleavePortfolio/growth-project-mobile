/**
 * BOWL-PHONE: the restaurant builder's route in Food's stack ('BuiltMeal'), over BOWL-PAGES' pages: it reads the menu and the
 * usual kept on this phone, the day and its target, and saves the meal as one line of the day: online, offline, or as a change
 * of a line that stands.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Alert, Platform } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AnalyticsEvents } from '../../../analytics/events';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import { useMacroTargets } from '../../../hooks/useMacroTargets';
import { isEffectivelyOnline, useNetworkStatus } from '../../../hooks/useNetworkStatus';
import { track } from '../../../lib/analytics';
import { refreshMenus, useKeptMenus } from '../../../lib/builtMeal/keptMenus';
import { readMeal } from '../../../lib/builtMeal/readMenu';
import { refit, startOf } from '../../../lib/builtMeal/rules';
import type { BuiltMeal } from '../../../lib/builtMeal/types';
import type { FoodStackParamList } from '../../../navigation/ClientNavigator';
import { builtMealApi } from '../../../services/api';
import { notifyPendingFoodLogs } from '../../../services/foodLogSync';
import { useClientStore } from '../../../store/clientStore';
import { errorMessage } from '../../../types/common';
import { Screen } from '../../../ui';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { StyleCLoadingLines, StyleCMasthead, StyleCPaper, useStyleCScreen } from '../../../ui/layout/StyleCPage';
import { getTodayString } from '../../../utils/date';
import { changeBuiltMeal, saveBuiltMeal } from '../../../utils/log/builtMealSave';
import { closeMealPhoto } from '../../../utils/log/mealPhoto';
import { countsInDay } from '../../../utils/log/queuedDay';
import { dayForNewLog } from '../../../utils/logDay';
import { MEAL_SECTIONS } from '../../../utils/log/types';
import BuiltMealPages, { type BuiltMealPagesProps } from './BuiltMealPages';

export default function BuiltMealScreen({ onSaved }: { onSaved?: () => void }) {
  const { chain, date: openedFor, mealType, link, meal: asked, entry } = useRoute<RouteProp<FoodStackParamList, 'BuiltMeal'>>().params;
  // A new meal goes to the day it was opened for, or to the new today when the page was left open past midnight (FOOD-1-M R2).
  const openedOn = useRef(getTodayString()).current;
  const shownDay = { selectedDate: openedFor, selectedOn: openedOn };
  const date = entry ? openedFor : dayForNewLog(shownDay);
  const navigation = useNavigation<NativeStackNavigationProp<FoodStackParamList, 'BuiltMeal'>>();
  const page = useStyleCScreen();
  const userId = useCurrentUser()?.id;
  const online = isEffectivelyOnline(useNetworkStatus());
  const kept = useKeptMenus(userId);
  // The menu it was opened with stays until it closes: a new version that lands in the middle moves nothing under the finger.
  const opened = useRef(kept.menus[chain]);
  opened.current ??= kept.menus[chain];
  const menu = opened.current;
  const usual = kept.usuals.find((u) => u.chain === chain);
  const targets = useMacroTargets();
  const { foodLogs, selectedDate, hasLoadedDay, refreshShownDay } = useClientStore();
  const [meal, setMeal] = useState<BuiltMeal | undefined>(asked);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const label = MEAL_SECTIONS.find((s) => s.type === mealType)?.label ?? 'Meal';

  // The Add sheet handed its photo of the meal on: the saved meal takes it, or it is let go with the sheet's own line.
  useEffect(() => closeMealPhoto, []);

  /** Today's sheet of a logged food: its amount, another meal of the day, and Delete. */
  const toSheet = () => navigation.popTo('FoodDay', entry ? { editEntry: entry.id } : undefined);
  const foodItemId = entry?.foodItemId;
  useEffect(() => {
    if (!foodItemId) return undefined;
    let here = true;
    const mine = usual?.food_item_id === foodItemId ? Promise.resolve(usual.meal)
      : builtMealApi.open(foodItemId).then((res) => readMeal(res.data)).catch(() => null);
    void mine.then((found) => { if (here) { if (found) setMeal(found); else toSheet(); } });
    return () => { here = false; };
  }, [foodItemId]);

  // A saved meal on the menu of now: what the chain no longer sells is said, not dropped in silence.
  const fitted = useMemo(() => (menu && meal ? refit(menu, meal) : null), [menu, meal]);
  const day = useMemo((): BuiltMealPagesProps['day'] => {
    if (!hasLoadedDay || selectedDate !== date || !targets || !(targets.calories > 0)) return null;
    const others = foodLogs.filter((l) => countsInDay(l) && l.id !== entry?.id);
    const sum = (rows: typeof others, of: 'calories' | 'protein') => rows.reduce((t, l) => t + l[of], 0);
    return {
      today: date === getTodayString(),
      target: { kcal: targets.calories, protein_g: targets.protein },
      eaten: { kcal: sum(others, 'calories'), protein_g: sum(others, 'protein') },
      meals: MEAL_SECTIONS.map((m) => ({ label: m.label, kcal: sum(others.filter((l) => l.mealType === m.type), 'calories') })).filter((m) => m.kcal > 0),
    };
  }, [hasLoadedDay, selectedDate, date, targets, foodLogs, entry?.id]);

  const save = async (built: BuiltMeal, makeUsual?: boolean) => {
    if (!userId || !menu || saving) return;
    const name = startOf(menu, built)?.line ?? menu.name;
    const logDay = dayForNewLog(shownDay);
    setSaving(true);
    setProblem(null);
    try {
      if (entry) await changeBuiltMeal(entry.id, { menu, meal: built, makeUsual });
      else await saveBuiltMeal({ menu, meal: built, date: logDay, mealType, link, makeUsual }, online);
      HapticService.success();
      if (!online && !entry) {
        void notifyPendingFoodLogs();
        navigation.goBack();
        Alert.alert('Saved offline', `${name} will sync to your log when you reconnect.`);
        return;
      }
      if (!entry) {
        track(AnalyticsEvents.MEAL_LOGGED, { meal_type: mealType, source: 'built_meal' });
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(`${name} added to ${label}.`);
      }
      await refreshShownDay(userId, entry ? openedFor : logDay, true);
      // It may be the usual now.
      void refreshMenus(userId);
      navigation.goBack();
      if (!entry) onSaved?.();
    } catch (err) {
      HapticService.error();
      setProblem(errorMessage(err, entry ? 'The entry was not changed. Keep this edit open and try again.' : 'This food was not added. Check the connection and try again.'));
    } finally {
      setSaving(false);
    }
  };

  if (!menu || (entry && !meal)) {
    return (
      <Screen style={page.style} contentStyle={page.contentStyle} testID="built-meal-loading">
        <StyleCMasthead loading onBack={() => navigation.goBack()} />
        <StyleCPaper><StyleCLoadingLines label="Loading" /></StyleCPaper>
      </Screen>
    );
  }
  const gone = fitted && fitted.lost.length > 0 ? `No longer on the menu: ${fitted.lost.join(', ')}.` : null;
  return (
    <BuiltMealPages
      menu={menu}
      meal={fitted?.meal}
      day={day}
      mealLabel={label}
      changing={!!entry}
      usual={usual ?? null}
      choice={kept.no_usual ? { first: !entry && !kept.no_usual.includes(chain) } : null}
      saving={saving}
      problem={problem ?? gone}
      onLog={(built, makeUsual) => void save(built, makeUsual)}
      onMoveOrDelete={entry ? toSheet : undefined}
      onClose={() => navigation.goBack()}
    />
  );
}
