/**
 * RECIPES-M and RECIPE-LIST-M: one recipe in a list, the drawn kitchen row (ctx#457 prep-plan .rrow; sheet 44): the tile, the
 * serif title with the kcal at its right, the time, the protein, carbs and fat of one serving, and the allergen line. At large
 * text the kcal stands before the other numbers, two on a line. One button that says all of it. A number that is missing leaves its words out.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View, type TextStyle, type ViewStyle } from 'react-native';
import { recipeAllergenSummary } from '../../lib/recipeAllergens';
import { recipeIcon, recipeTime, type LibraryRecipe } from '../../lib/recipeLibrary';
import { useTheme } from '../../theme/ThemeProvider';
import { typography, type SemanticTokens } from '../../theme/tokens';
import { StyleCThumb } from '../../ui/layout/StyleCPage';

const whole = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : null);

export interface RecipeRowProps {
  recipe: LibraryRecipe;
  /** The Prep guide says how many servings a recipe makes, after the time. */
  servings?: boolean;
  onPress: (id: string) => void;
}

/** Said once on a page, over the first row's numbers. */
export function PerServing() {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  return <Text style={styles.perServing}>Per serving</Text>;
}

/**
 * Words with a middle dot between them. Each dot hangs on the word after it and the box cuts off what stands left of its edge, so
 * where the words take a second line no dot is left at the end of the first or at the start of the next.
 */
function Dotted({ words, style, box }: { words: string[]; style: TextStyle; box?: ViewStyle }) {
  const room = 12 * useWindowDimensions().fontScale;
  if (words.length === 0) return null;
  return (
    <View style={[dotted.box, box]}>
      <View style={[dotted.line, { marginLeft: -room }]}>
        {words.map((word) => (
          <View key={word} style={dotted.word}>
            <Text style={[style, { width: room }, dotted.dot]}>·</Text>
            <Text style={style}>{word.replace(/ /g, '\u00a0')}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}
const dotted = StyleSheet.create({ box: { overflow: 'hidden' }, line: { flexDirection: 'row', flexWrap: 'wrap' }, word: { flexDirection: 'row' }, dot: { textAlign: 'center' } });

function RecipeRow({ recipe, servings = false, onPress }: RecipeRowProps) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const big = useWindowDimensions().fontScale > 1.15;
  const kcal = whole(recipe.calories);
  const makes = servings ? whole(recipe.servings) : null;
  const first = [recipeTime(recipe), makes === null ? '' : `${makes} ${makes === '1' ? 'serving' : 'servings'}`].filter(Boolean);
  const grams = (['protein', 'carbs', 'fat'] as const).flatMap((key) => (whole(recipe[key]) === null ? [] : [`${whole(recipe[key])} g ${key}`]));
  const four = [...(big && kcal ? [`${kcal} kcal`] : []), ...grams];
  const allergens = recipeAllergenSummary(recipe);
  return (
    <TouchableOpacity style={styles.row} onPress={() => onPress(recipe.id)} activeOpacity={0.7} accessibilityRole="button"
      accessibilityLabel={[recipe.title, ...first, ...(kcal ? [`${kcal} kcal`] : []), ...grams, allergens].join(', ')}>
      <StyleCThumb uri={recipe.image_url || undefined} icon={recipeIcon(recipe)} size={big ? 52 : 64} />
      <View style={styles.words}>
        <View style={styles.head}>
          <View style={styles.lead}>
            <Text style={styles.title}>{recipe.title}</Text>
            <Dotted words={first} style={styles.meta} box={styles.under} />
          </View>
          {big || !kcal ? null : (
            <View style={styles.kcal}>
              <Text style={styles.kcalNumber}>{kcal}</Text>
              <Text style={styles.kcalUnit}>kcal</Text>
            </View>
          )}
        </View>
        {(big ? [four.slice(0, 2), four.slice(2)] : [four]).map((line, i) => <Dotted key={i} words={line} style={styles.numbers} />)}
        <Text style={styles.allergens}>{allergens}</Text>
      </View>
    </TouchableOpacity>
  );
}
export default React.memo(RecipeRow);

const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingVertical: 14, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: sc.border },
  words: { flex: 1 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  lead: { flex: 1 },
  title: { ...typography.h3, fontSize: 21, lineHeight: 26.25, letterSpacing: 0, color: sc.textPrimary },
  meta: { ...typography.bodySmall, lineHeight: 20.3, color: sc.textMuted, fontVariant: ['tabular-nums'] },
  under: { marginTop: 3 },
  numbers: { ...typography.bodySmall, lineHeight: 20.3, color: sc.textPrimary, fontVariant: ['tabular-nums'] },
  allergens: { ...typography.bodySmall, fontSize: 13, lineHeight: 18.85, marginTop: 1, color: sc.textMuted },
  kcal: { alignItems: 'flex-end', paddingTop: 4 },
  kcalNumber: { fontSize: 17, fontFamily: 'Inter_600SemiBold', fontWeight: '600', letterSpacing: 0, color: sc.textPrimary, fontVariant: ['tabular-nums'] },
  perServing: { fontSize: 12, lineHeight: 14, fontFamily: 'Inter_400Regular', letterSpacing: 0.4, color: sc.textMuted, marginLeft: 'auto' },
  kcalUnit: { fontSize: 12, fontFamily: 'Inter_400Regular', letterSpacing: 0.4, color: sc.textMuted, fontVariant: ['tabular-nums'] },
});
