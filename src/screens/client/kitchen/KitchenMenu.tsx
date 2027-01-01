/**
 * The Kitchen's menu rows, and the small menu of them at the foot of the Food day (RECIPES-FOOD-M, owner #CABO-E34: "The recipes
 * should be under food"): Recipes with how many there are, the Grocery list (GROCERY-FOOD-M, #CABO-E38; "Shopping list" where the
 * server has the one list), then the Prep guide.
 */
import React, { useMemo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useQuery } from '@tanstack/react-query';
import { recipesApi } from '../../../services/api';
import { RECIPES_READY } from '../../../config/recipesAvailability';
import { shopWords, useOneList } from '../grocery/oneList';
import type { CurrentUser } from '../../../hooks/useCurrentUser';
import { dietOf, forDiet, type LibraryRecipe } from '../../../lib/recipeLibrary';
import { useTheme } from '../../../theme/ThemeProvider';
import { radius, schemeCard, schemeCardOutline, typography, type SemanticTokens } from '../../../theme/tokens';
import { WORDS, recipesDetail } from './kitchen';

type IconName = React.ComponentProps<typeof Ionicons>['name'];

/** The Recipes page's own read (RecipesScreen.tsx listQuery): one list for the page and for every count of it. */
export const recipesRead = () => ({
  queryKey: ['recipes'],
  queryFn: () => recipesApi.list().then((r) => r.data as LibraryRecipe[]),
  staleTime: 5 * 60 * 1000,
  enabled: RECIPES_READY,
});
/** RECIPES-M: what the Recipes page shows on All, by its own function: the client's diet leaves some of the app's out. */
export const recipesOnAll = (data: LibraryRecipe[] | undefined, profile: CurrentUser['profile']): LibraryRecipe[] | null =>
  (Array.isArray(data) ? forDiet(data, dietOf(profile)) : null);

/** One row: icon, label, its count when its read succeeded, chevron. */
export function MenuRow({ icon, label, detail, onPress, first }: {
  icon: IconName; label: string; detail?: string | null; onPress: () => void; first?: boolean;
}) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => menuStyles(sc), [sc]);
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [s.row, !first && s.rule, pressed && s.pressed]} testID={`kitchen-row-${label}`}>
      <Ionicons name={icon} size={22} color={sc.textPrimary} />
      <Text style={[s.flex, s.menuLabel]}>{label}</Text>
      {detail ? <Text style={s.detail}>{detail}</Text> : null}
      <Ionicons name="chevron-forward" size={20} color={sc.textPrimary} />
    </Pressable>
  );
}

type Navigation = { navigate: (name: string) => void };

const FOOT = { marginTop: 20, marginBottom: 0 };
/**
 * The number stands beside Recipes once the list was read and holds one; without it the row is the same row. The Grocery list
 * needs no recipe: its row stands also when there are none to open.
 */
export function FoodDayMenu({ navigation, profile }: { navigation: Navigation; profile: CurrentUser['profile'] }) {
  const { semanticColors: sc } = useTheme();
  const s = useMemo(() => menuStyles(sc), [sc]);
  const count = recipesOnAll(useQuery(recipesRead()).data, profile)?.length;
  const { list } = useOneList();
  return (
    <View style={[s.card, FOOT]} testID="food-day-menu">
      {RECIPES_READY ? <MenuRow icon="restaurant-outline" label={WORDS.recipes} detail={count ? recipesDetail(count, 0, null) : null} onPress={() => navigation.navigate('Recipes')} first /> : null}
      <MenuRow icon="cart-outline" label={shopWords(WORDS.grocery, !!list)} onPress={() => navigation.navigate('GroceryList')} first={!RECIPES_READY} />
      {RECIPES_READY ? <MenuRow icon="clipboard-outline" label={WORDS.prep} onPress={() => navigation.navigate('PrepGuide')} /> : null}
    </View>
  );
}

/** The cream card and its rows; the Kitchen page draws its other cards with the same ones. */
export const menuStyles = (sc: SemanticTokens) => StyleSheet.create({
  flex: { flex: 1 },
  // Every panel is the cream card (203-D40 op 1): the forest left edge, the border colour on the other three sides.
  card: { ...schemeCard, ...schemeCardOutline, borderTopWidth: 1, borderRightWidth: 1, borderBottomWidth: 1,
    borderRadius: radius.card, overflow: 'hidden', marginBottom: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50, paddingHorizontal: 16, paddingVertical: 12 },
  rule: { borderTopWidth: 1, borderColor: sc.border },
  pressed: { opacity: 0.6 },
  menuLabel: { ...typography.h4, fontSize: 17, lineHeight: 24, letterSpacing: 0, color: sc.textPrimary },
  detail: { ...typography.bodySmall, fontSize: 15, lineHeight: 21, color: sc.textMuted, fontVariant: ['tabular-nums'], flexShrink: 1, textAlign: 'right' },
});
