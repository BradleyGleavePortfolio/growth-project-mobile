/** MEAL-FOODS-EAT-M (sheet 47, frame 7): the foods of a plan meal where it is eaten, one a row, its amount at the right. */
import React, { useState } from 'react';
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import HapticPressable from '../HapticPressable';
import { useTheme } from '../../theme/ThemeProvider';
import { colors, layout, typography } from '../../theme/tokens';
import { same, type MealFood } from '../../utils/log/foodDay';

/** `few`: a longer list shows only so many foods until "Show all" is tapped; one food more than that is no longer list. */
export default function PlanFoods({ meal, foods, few = Infinity }: { meal: string; foods: MealFood[]; few?: number }) {
  const { semanticColors: sc } = useTheme();
  const large = useWindowDimensions().fontScale > 1.3;
  const [all, setAll] = useState(false);
  if (foods.length === 0) return null;
  // A food picked as a meal bears the meal's name, which stands above already.
  if (foods.length === 1 && same(foods[0].name, meal)) return foods[0].portion ? <Text style={s.words}>{foods[0].portion}</Text> : null;
  const shown = all || foods.length <= few + 1 ? foods : foods.slice(0, few);
  return (
    <View>
      {shown.map((f, i) => (
        <View key={i} style={s.row} accessible accessibilityLabel={f.portion ? `${f.name}, ${f.portion}` : f.name} testID="plan-food">
          <Text style={[s.words, s.name, large && s.nameLarge]}>{f.name}</Text>
          {f.portion ? <Text style={[s.words, s.amount]}>{f.portion}</Text> : null}
        </View>
      ))}
      {shown.length < foods.length ? (
        <HapticPressable intent="light" disableAnimation onPress={() => setAll(true)} accessibilityRole="button" style={s.link}>
          <Text style={[s.linkText, { color: sc.accentText }]}>{`Show all ${foods.length}`}</Text>
        </HapticPressable>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  // An amount with room beside more than half the row stands there and the name wraps next to it; a longer one goes under the name.
  row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 10 },
  words: { ...typography.bodySmall, fontSize: 15, lineHeight: 24, color: colors.charcoal },
  name: { flexGrow: 1, flexShrink: 1, flexBasis: '55%' },
  nameLarge: { flexBasis: '100%' },
  amount: { flexShrink: 1, marginLeft: 'auto', textAlign: 'right' },
  link: { minHeight: layout.touchMin, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { ...typography.bodyMd, fontSize: 15, textDecorationLine: 'underline' },
});
