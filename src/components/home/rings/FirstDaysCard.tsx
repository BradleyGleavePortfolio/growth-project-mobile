/**
 * THIRTY-DAYS: the way from Home into "Your first 30 days": the day, what was done and logged, one tap. For a client whose coach
 * switched the page on; anybody else, and every server of before it, has no card. Drawn as Home's tiles are.
 */
import React, { useEffect, useRef } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, radius, typography } from '../../../theme/tokens';
import { HapticService } from '../../../ui/haptics/haptics.service';
import { homeLine } from '../../firstDays/firstDaysWords';
import { useFirstDays } from '../../firstDays/useFirstDays';

/** `pulled`: Home's own pull is on its way. */
export default function FirstDaysCard({ pulled }: { pulled: boolean }) {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { data: page, refetch } = useFirstDays();
  const again = useRef(refetch);
  again.current = refetch;
  useEffect(() => { if (pulled) void again.current(); }, [pulled]);
  if (!page) return null;
  const title = page.done ? 'All 30 days' : `Day ${page.day}`;
  const line = homeLine(page);
  return (
    <Pressable onPress={() => { void HapticService.selection(); navigation.navigate('FirstDays'); }} accessibilityRole="button" accessibilityLabel={`First 30 days. ${title}, ${line}`}
      style={({ pressed }) => [s.card, { backgroundColor: sc.bgSurface, borderColor: sc.accent }, pressed && s.pressed]} testID="home-first-days">
      <View style={s.head}>
        <Text style={[typography.eyebrow, s.grow, { color: colors.graphite }]} maxFontSizeMultiplier={1.4}>First 30 days</Text>
        <Ionicons name="chevron-forward" size={18} color={sc.textMuted} />
      </View>
      <View style={s.words}>
        <Text style={[typography.h2, s.day, { color: sc.textPrimary }]} maxFontSizeMultiplier={1.4}>{title}</Text>
        <Text style={[typography.bodySmall, s.line, { color: sc.textPrimary }]}>{line}</Text>
      </View>
      <View style={[s.bar, { backgroundColor: sc.border }]}><View style={[s.full, { backgroundColor: sc.accent, width: `${Math.round((page.done ? 1 : page.day / page.of) * 100)}%` }]} /></View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  card: { marginTop: 20, borderRadius: radius.card, borderWidth: 1, padding: 14, gap: 6 },
  pressed: { opacity: 0.7 },
  head: { flexDirection: 'row', alignItems: 'center' },
  grow: { flex: 1 },
  words: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 10 },
  day: { fontSize: 26, lineHeight: 33, letterSpacing: 0.3, fontVariant: ['lining-nums'] },
  line: { flexShrink: 1 },
  bar: { height: 4, borderRadius: radius.chip, marginTop: 4, overflow: 'hidden' }, // HomeTile's own
  full: { height: 4, borderRadius: radius.chip },
});
