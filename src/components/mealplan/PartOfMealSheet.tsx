/**
 * MEAL-FOODS-EAT-M (sheet 47, frame 8): "Only part of it". The foods of a plan meal, all ticked; a tap unticks one that was not
 * eaten, the sum follows, and one button logs what is ticked as one entry. It writes nothing itself: `onLog` gets what was
 * eaten and the page logs it as it logs the whole meal. The page mounts it to open it, so every opening starts with all foods
 * ticked, with the meal as it was then; a log that failed leaves it open, with the reason over the button.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import HapticPressable from '../HapticPressable';
import SheetGrip from '../log/SheetGrip';
import { PrimaryButton, TextLink, footerBottomPadding, useScreenInsets } from '../../ui';
import { StyleCCheck } from '../../ui/layout/StyleCPage';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, typography } from '../../theme/tokens';
import type { MealFood } from '../../utils/log/foodDay';
import { eatenOf, type Eaten } from '../../utils/log/mealFoods';
import { fourNumbers } from '../../screens/client/mealplan/planMeal';

export default function PartOfMealSheet({ meal, foods, saving, failure, onLog, onClose }: {
  meal: Eaten; foods: MealFood[]; saving: boolean; failure: string | null; onLog: (eaten: Eaten) => void; onClose: () => void;
}) {
  const { semanticColors: sc } = useTheme();
  const insets = useScreenInsets();
  const large = useWindowDimensions().fontScale > 1.3;
  const quiet = { color: sc.textMuted };
  const [ticks, setTicks] = useState(() => foods.map(() => true));
  const count = ticks.filter(Boolean).length;
  const eaten = eatenOf(meal, foods, ticks);
  const sum = fourNumbers(eaten.kcal, eaten.protein, eaten.carbs, eaten.fat);
  const close = () => { if (!saving) onClose(); };
  // Android reads a changed sum and a failure by their live region; an iPhone is told, after the row's own state.
  const said = useRef(sum);
  useEffect(() => {
    if (Platform.OS === 'ios' && said.current !== sum) AccessibilityInfo.announceForAccessibilityWithOptions(sum, { queue: true });
    said.current = sum;
  }, [sum]);
  useEffect(() => {
    if (Platform.OS === 'ios' && failure) AccessibilityInfo.announceForAccessibilityWithOptions(failure, { queue: true });
  }, [failure]);
  return (
    <Modal visible transparent animationType="fade" onRequestClose={close}>
      <View style={[s.overlay, { backgroundColor: sc.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessibilityRole="button" accessibilityLabel="Close" />
        <View style={[s.sheet, { backgroundColor: sc.bgPrimary }]} accessibilityViewIsModal testID="part-of-meal-sheet">
          <SheetGrip />
          <ScrollView style={s.foods} testID="part-of-meal-foods">
            <Text style={[s.overline, quiet]}>Only part of it</Text>
            <Text style={[s.title, { color: sc.textPrimary }]} accessibilityRole="header">{meal.name}</Text>
            <Text style={[s.hint, quiet]}>Tap what you did not eat.</Text>
            {foods.map((f, i) => {
              const ink = { color: ticks[i] ? sc.textPrimary : sc.textMuted };
              const number = Math.round(Number(f.kcal)).toLocaleString('en-US');
              const kcal = <Text style={[s.kcal, ink]}>{`${number} `}<Text style={[s.unit, quiet]}>kcal</Text></Text>;
              return (
                <HapticPressable key={i} intent="light" disableAnimation disabled={saving} onPress={() => setTicks((now) => now.map((on, j) => (j === i ? !on : on)))}
                  accessibilityRole="checkbox" accessibilityLabel={[f.name, f.portion, `${number} kcal`].filter(Boolean).join(', ')}
                  accessibilityState={{ checked: ticks[i], disabled: saving }} style={[s.row, { borderTopColor: sc.border }]}>
                  <StyleCCheck checked={ticks[i]} />
                  <View style={s.words}>
                    <Text style={[s.name, ink]}>{f.name}</Text>
                    {f.portion ? <Text style={[s.amount, quiet]}>{f.portion}</Text> : null}
                    {large ? kcal : null}
                  </View>
                  {large ? null : kcal}
                </HapticPressable>
              );
            })}
          </ScrollView>
          <View style={[s.foot, { borderTopColor: sc.border, paddingBottom: footerBottomPadding(insets.bottom) }]}>
            <Text style={[s.sum, { color: sc.textPrimary }]} accessibilityLiveRegion="polite" testID="part-of-meal-sum">{sum}</Text>
            {failure ? <Text style={[s.failure, { color: sc.textPrimary }]} accessibilityRole="alert" accessibilityLiveRegion="assertive">{failure}</Text> : null}
            <PrimaryButton wrap label={saving ? 'Saving\u2026' : count === foods.length ? `Log all ${count} foods` : `Log ${count} of ${foods.length} foods`}
              disabled={saving || count === 0} onPress={() => onLog(eaten)} style={s.button} testID="part-of-meal-log" />
            <TextLink label="Cancel" tone="accent" disabled={saving} onPress={close} style={s.cancel} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

// LogPlannedMealButton's sheet: its grip, small line, serif name, quiet words and one forest button. The foods scroll, the foot stays.
const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'flex-end' },
  sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, maxHeight: '92%' },
  foods: { flexGrow: 0, flexShrink: 1, paddingHorizontal: layout.gutter },
  overline: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', marginBottom: 2 },
  title: typography.h2,
  hint: { ...typography.bodySmall, lineHeight: 20, marginTop: 4, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 58, paddingVertical: 7, borderTopWidth: 1 },
  words: { flex: 1, minWidth: 0 },
  name: { ...typography.bodyMd, lineHeight: 22 },
  amount: { ...typography.bodySmall, lineHeight: 20 },
  kcal: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 22, fontVariant: ['tabular-nums'] },
  unit: typography.bodySmall,
  foot: { paddingHorizontal: layout.gutter, borderTopWidth: 1, paddingTop: 12 },
  sum: { ...typography.bodyMd, fontSize: 15, lineHeight: 22, letterSpacing: 0 },
  failure: { ...typography.bodySmall, lineHeight: 20, marginTop: 4 },
  button: { marginTop: 12 },
  cancel: { marginTop: 4 },
});
