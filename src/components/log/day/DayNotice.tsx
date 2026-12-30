/**
 * FOOD-DAY-ONE-M: what a Food page says when a part of it did not load, on the food area's warm notice with "Try again": the
 * day itself (LogScreen) and the coach's plan (FoodDayView). It stands first on the paper, over the buttons.
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { QuietTextButton } from '../../../ui';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout } from '../../../theme/tokens';
import { portionStyles } from '../QuantityPickerModal';

export default function DayNotice({ message, onRetry, busy, testID }: { message: string; onRetry: () => void; busy: boolean; testID: string }) {
  const { semanticColors: sc } = useTheme();
  const portion = useMemo(() => portionStyles(sc), [sc]);
  return (
    <View style={[portion.failure, s.block]} testID={testID} accessibilityLiveRegion="polite">
      <Text style={portion.failureText}>{message}</Text>
      <QuietTextButton label="Try again" disabled={busy} onPress={onRetry} testID={`${testID}-retry`} style={s.retry} />
    </View>
  );
}

const s = StyleSheet.create({
  block: { marginTop: 0, marginBottom: layout.sectionPadY, paddingBottom: 0 },
  retry: { marginLeft: -4 },
});
