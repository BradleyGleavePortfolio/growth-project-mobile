/**
 * MEAL-FOODS-M (owner's sheet 47, frame 3): Add foods. The client's food search over the coach's own foods, one food after
 * another. Done, Back and the swipe hand the added foods to the meal page under it, once; the meal page saves them.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Platform, StyleSheet, Text, View, useWindowDimensions, type TextInput } from 'react-native';
import { usePreventRemove } from '@react-navigation/native';
import type { MealTemplateItem } from '../../../api/mealTemplatesApi';
import FoodSearchView, { type BrowseTab } from '../../../components/log/FoodSearchView';
import { useMealTemplates } from '../../../hooks/useMealTemplates';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { Screen } from '../../../ui/layout/Screen';
import { foodsOfMeals, mealSum, shortName } from '../../../utils/log/mealFoods';
import type { ProgramsScreenProps } from '../programs/types';
import { FoodAmountPage, MAX_FOODS, amountOf, type FoodAmount } from './MealFoodsBlock';
import { Masthead, macroLine } from './mealUi';
import { useFoodBank } from './useFoodBank';

const NO_FOODS = { title: 'No foods yet', line: 'Search above. Foods you use in meals will stand here.' };
/** A longer name would push Done off a small phone with large text; then its first words are said, or none. */
const NAME_IN_FOOT = 60;

/** The search box has the keyboard. The amount page over this one has a box of its own, which does not count. */
function useTyping(box: React.RefObject<TextInput | null>) {
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const heard = [Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setTyping(!!box.current?.isFocused())),
      Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setTyping(false))];
    return () => heard.forEach((h) => h.remove());
  }, [box]);
  return typing;
}

export default function MealFoodsScreen({ route, navigation }: ProgramsScreenProps<'MealFoods'>) {
  const { semanticColors: sc } = useTheme();
  const { mealName, foods } = route.params;
  const { data, isError } = useMealTemplates();
  const own = useMemo(() => foodsOfMeals(data ?? []), [data]);
  const bank = useFoodBank(own.recent, own.frequent);
  const [tab, setTab] = useState<BrowseTab>('recent');
  const [added, setAdded] = useState<MealTemplateItem[]>([]);
  const [at, setAt] = useState<FoodAmount | null>(null);
  const box = useRef<TextInput>(null);
  const typing = useTyping(box);
  const { height, fontScale } = useWindowDimensions();

  const [left, setLeft] = useState(0); // when the page was left with foods: the meal page takes each moment once
  const leave = () => setLeft((before) => before || Date.now());
  usePreventRemove(added.length > 0 && !left, leave);
  useEffect(() => {
    if (left) navigation.popTo('MealEditor', { picked: { foods: added, at: left } }, { merge: true });
  }, [left, added, navigation]);

  const sum = mealSum([...foods, ...added]);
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
  const top = (
    <Masthead title={typing ? null : <Text accessibilityRole="header" style={[typography.h1, { color: sc.textOnAccent }]}>Add foods</Text>} sub={typing ? undefined : [mealName, numbers].filter(Boolean).join(' · ') || undefined} onBack={() => navigation.goBack()}
      trailing={typing && numbers ? <Text style={[typography.body, st.numbers, { color: sc.textOnMastheadMuted }]}>{numbers}</Text> : undefined} />
  );
  const shown = last && [last, shortName(last)].find((name) => name.length <= NAME_IN_FOOT);
  return (
    <>
      <Screen edges={['bottom']} scroll={false} contentStyle={st.page} testID="foods-page" footer={added.length ? (
        <>
          {typing ? null : <Text accessibilityLiveRegion="polite" accessibilityLabel={spoken} style={[typography.bodySmall, st.added, { color: sc.textMuted }]}>{shown ? `Added ${shown}.` : 'Added.'}</Text>}
          <PrimaryButton label="Done" testID="foods-done" onPress={leave} />
        </>
      ) : <></>}>
        {still ? top : null}
        <View style={st.list}>
          {/* The key: after each added food the coach is back at the top of the search, wherever the food was found. */}
          <FoodSearchView key={added.length} over={still ? undefined : <View style={st.over}>{top}</View>} {...bank.view} searchBox={box}
            recentTab={tab} onRecentTabChange={setTab} recentFoods={own.recent} frequentFoods={own.frequent} browseLoading={!data && !isError} browseUnavailable={!data && isError}
            emptyWords={NO_FOODS} onSelectFood={(food) => { Keyboard.dismiss(); setAt(amountOf(food, bank.first(food))); }} />
        </View>
      </Screen>
      <FoodAmountPage at={at} onChange={setAt} mealName={mealName} full={foods.length + added.length >= MAX_FOODS}
        onSave={(food) => { setAdded((before) => [...before, food]); bank.view.onClearSearch(); }} />
    </>
  );
}

const st = StyleSheet.create({
  page: { paddingBottom: 0 },
  list: { flex: 1, marginHorizontal: -layout.gutter }, // FoodSearchView keeps the page's margins itself
  over: { paddingHorizontal: layout.gutter },
  numbers: { flexShrink: 1, textAlign: 'right' },
  added: { textAlign: 'center' },
});
