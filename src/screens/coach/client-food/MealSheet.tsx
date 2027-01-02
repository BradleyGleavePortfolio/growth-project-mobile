/** The foods of one meal, each with its own numbers, and the way to the client's chat. */
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { PrimaryButton } from '../../../ui/buttons/PrimaryButton';
import { useScreenInsets } from '../../../ui/layout/Screen';
import { eatenWords } from '../../../utils/coach/eatenWords';
import { foodNumbers, kcalWords, mealNumbers, SOFT, type EatenMeal } from './clientFood';

const CAP = 1.3;

export function MealSheet({ meal, first, onClose, onMessage }: { meal: EatenMeal; first: string; onClose: () => void; onMessage: () => void }) {
  const sc = useTheme().semanticColors;
  const bottom = useScreenInsets().bottom;
  const ink = { color: sc.textPrimary };
  const soft = [ink, SOFT];
  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={[s.dim, { backgroundColor: sc.overlay }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessible={false} importantForAccessibility="no" testID="meal-sheet-dim" />
        <View style={[s.sheet, { backgroundColor: sc.bgPrimary, paddingBottom: Math.max(bottom, 16) + 8 }]} accessibilityViewIsModal testID="meal-sheet">
          <View style={[s.grab, { backgroundColor: sc.border }]} />
          <View style={s.top}>
            <Text maxFontSizeMultiplier={CAP} style={[s.small, { color: sc.textMuted }]}>{meal.time}</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={s.close}>
              <Ionicons name="close" size={22} color={sc.textPrimary} />
            </Pressable>
          </View>
          <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
            <Text accessibilityRole="header" maxFontSizeMultiplier={CAP} style={[s.name, ink]}>{meal.name}</Text>
            <Text maxFontSizeMultiplier={CAP} style={[s.sum, soft]}>{`${kcalWords(meal.foods)}. ${mealNumbers(meal.foods)}`}</Text>
            {meal.foods.map((food) => (
              <View key={food.id} style={[s.food, { borderTopColor: sc.border }]}>
                <View style={s.row}>
                  <Text maxFontSizeMultiplier={CAP} style={[s.what, ink]}>{eatenWords([food])}</Text>
                  <Text maxFontSizeMultiplier={CAP} style={[s.kcal, ink]}>{kcalWords([food])}</Text>
                </View>
                <Text maxFontSizeMultiplier={CAP} style={[s.small, soft]}>{foodNumbers(food)}</Text>
              </View>
            ))}
          </ScrollView>
          <PrimaryButton label={`Message ${first}`} onPress={onMessage} style={s.message} />
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  dim: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '90%', borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, paddingHorizontal: 20, paddingTop: 10 },
  grab: { width: 36, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 10 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  close: { width: layout.touchMin, height: layout.touchMin, marginRight: -12, alignItems: 'center', justifyContent: 'center' },
  name: { fontFamily: 'CormorantGaramond_500Medium', fontSize: 36, lineHeight: 45 },
  sum: { ...typography.body, fontSize: 15, lineHeight: 21, letterSpacing: 0, marginTop: 4, marginBottom: 14 },
  food: { borderTopWidth: 1, paddingVertical: 13 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 },
  what: { ...typography.h4, flexShrink: 1, lineHeight: 24 },
  kcal: { ...typography.bodyMd, fontSize: 15, lineHeight: 22, letterSpacing: 0, fontVariant: ['tabular-nums'] },
  small: { ...typography.bodySmall, lineHeight: 20, marginTop: 2 },
  message: { marginTop: 8 },
});
