/**
 * COACH-SESSION-C-M: what came of a press on the page of one session, in its foot, under the call link and in the sheet that cancels.
 * With large text a long one keeps to its room and scrolls in it, so that the buttons under it never leave the screen.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo, Platform, ScrollView, StyleSheet, Text, useWindowDimensions } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography } from '../../../theme/tokens';

/** An iPhone reads no live region by itself. */
export function useAloud(words: string | null | undefined): void {
  useEffect(() => { if (words && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(words); }, [words]);
}

export function Answer({ words, aloud = words, testID, onCome }: { words: string; aloud?: string; testID?: string; onCome?: () => void }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { height } = useWindowDimensions();
  useAloud(aloud);
  return (
    <ScrollView style={[s.room, { maxHeight: height * 0.3 }]} alwaysBounceVertical={false} onLayout={onCome}>
      <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, { color: sc.textPrimary }]} testID={testID}>{words}</Text>
    </ScrollView>
  );
}

const s = StyleSheet.create({ room: { flexGrow: 0 } });
