/**
 * RECIPES-M: one recipe in a list, the drawn kitchen row (ctx#457 prep-plan .rrow; sheet 44): the tile, the serif title, the
 * time and a second number, the allergen line, and the kcal at the right or, at large text, in the line. One button that
 * says all of it. A number that is missing leaves its words out.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import { recipeAllergenSummary } from '../../lib/recipeAllergens';
import { recipeIcon, recipeTime, type LibraryRecipe } from '../../lib/recipeLibrary';
import { useTheme } from '../../theme/ThemeProvider';
import { typography, type SemanticTokens } from '../../theme/tokens';
import { StyleCThumb } from '../../ui/layout/StyleCPage';

const whole = (n: number | null | undefined) => (typeof n === 'number' && Number.isFinite(n) ? Math.round(n).toLocaleString('en-US') : null);

export interface RecipeRowProps {
  recipe: LibraryRecipe;
  /** What stands after the time: the protein, or on the Prep guide the servings. */
  second?: 'protein' | 'servings';
  onPress: (id: string) => void;
}

function RecipeRow({ recipe, second = 'protein', onPress }: RecipeRowProps) {
  const { semanticColors: sc } = useTheme();
  const styles = useMemo(() => makeStyles(sc), [sc]);
  const big = useWindowDimensions().fontScale > 1.15;
  const kcal = whole(recipe.calories);
  const number = whole(recipe[second]);
  const numberWords = number === null ? '' : second === 'protein' ? `${number} g protein` : `${number} ${number === '1' ? 'serving' : 'servings'}`;
  const meta = [recipeTime(recipe), numberWords].filter(Boolean);
  const allergens = recipeAllergenSummary(recipe);
  const line = [...meta, ...(big && kcal ? [`${kcal}\u00a0kcal`] : [])].join(' · ');
  return (
    <TouchableOpacity style={styles.row} onPress={() => onPress(recipe.id)} activeOpacity={0.7} accessibilityRole="button"
      accessibilityLabel={[recipe.title, ...meta, ...(kcal ? [`${kcal} kcal`] : []), allergens].join(', ')}>
      <StyleCThumb uri={recipe.image_url || undefined} icon={recipeIcon(recipe)} size={big ? 52 : 64} />
      <View style={styles.words}>
        <Text style={styles.title}>{recipe.title}</Text>
        {line ? <Text style={styles.meta}>{line}</Text> : null}
        <Text style={styles.allergens}>{allergens}</Text>
      </View>
      {big || !kcal ? null : (
        <View style={styles.kcal}>
          <Text style={styles.kcalNumber}>{kcal}</Text>
          <Text style={styles.kcalUnit}>kcal</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}
export default React.memo(RecipeRow);

const makeStyles = (sc: SemanticTokens) => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 16, paddingVertical: 14, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: sc.border },
  words: { flex: 1 },
  title: { ...typography.h3, fontSize: 21, lineHeight: 26.25, letterSpacing: 0, color: sc.textPrimary },
  meta: { ...typography.bodySmall, lineHeight: 20.3, color: sc.textMuted, fontVariant: ['tabular-nums'], marginTop: 3 },
  allergens: { ...typography.bodySmall, fontSize: 13, lineHeight: 18.85, marginTop: 1, color: sc.textMuted },
  kcal: { alignItems: 'flex-end', paddingTop: 4 },
  kcalNumber: { fontSize: 17, fontFamily: 'Inter_600SemiBold', fontWeight: '600', letterSpacing: 0, color: sc.textPrimary, fontVariant: ['tabular-nums'] },
  kcalUnit: { fontSize: 12, fontFamily: 'Inter_400Regular', letterSpacing: 0.4, color: sc.textMuted, fontVariant: ['tabular-nums'] },
});
