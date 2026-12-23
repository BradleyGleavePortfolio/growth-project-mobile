/**
 * The green coach card of a client with no coach (MOCK-C3 style B, B_coachless): what is missing, then Join a coach and
 * Contact support. One card for the Messages list, which drew it first, and for the thread's own page
 * (MESSAGES-NO-COACH-C-M). The buttons' words come from the page; it imports no other part of the coachless pages.
 * Every text grows with the phone's text size, up to where its longest word still fits a line 320 pt wide.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { gold, radius, typography } from '../../theme/tokens';

interface CardAction { label: string; onPress: () => void; testID: string }

export default function NoCoachCard({ body = 'Messages open once you join a coach. Need help finding one? Contact support.', join, support, testID }: {
  body?: string; join: CardAction | null; support: CardAction | null; testID: string;
}): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  // The first button is the cream one, the second is outlined.
  const button = ({ label, onPress, testID: id }: CardAction, filled: boolean) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} testID={id}
      style={({ pressed }) => [s.action, filled ? { backgroundColor: sc.textOnAccent } : [s.outline, { borderColor: sc.textOnMastheadMuted }], pressed && s.pressed]}>
      <Text maxFontSizeMultiplier={1.6} style={[s.actionText, { color: filled ? sc.accent : sc.textOnAccent }]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[s.card, { backgroundColor: sc.accent }]} testID={testID}>
      <Text maxFontSizeMultiplier={2} style={[s.over, { color: gold[200] }]}>Your coach</Text>
      <Text accessibilityRole="header" maxFontSizeMultiplier={1.4} style={[s.title, { color: sc.textOnAccent }]}>No coach connected</Text>
      <Text maxFontSizeMultiplier={3} style={[s.body, { color: sc.textOnAccent }]}>{body}</Text>
      <View style={s.actions}>
        {join ? button(join, true) : null}
        {support ? button(support, !join) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  // C3 Style B: 18 pt inside the card, as drawn, so the drawn lines keep their breaks at 390 pt.
  card: { borderRadius: radius.sheet, padding: 18, paddingBottom: 16, gap: 0 },
  over: { ...typography.eyebrow, fontFamily: 'Inter_600SemiBold', fontWeight: '600', lineHeight: 14.3, letterSpacing: 1.6 },
  title: { ...typography.h1, fontFamily: 'CormorantGaramond_500Medium', fontWeight: '500', letterSpacing: 0, marginTop: 4 },
  body: { ...typography.body, fontSize: 15, lineHeight: 22.5, letterSpacing: 0, marginTop: 10 },
  // B_coachless: 10 pt apart and no side padding, as drawn, so "Contact support" keeps one line at 360 pt.
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 },
  action: { flexGrow: 1, flexBasis: 128, minHeight: 48, borderRadius: radius.button, paddingHorizontal: 0, paddingVertical: 10, alignItems: 'center', justifyContent: 'center' },
  outline: { borderWidth: 1 },
  pressed: { opacity: 0.85 },
  // Semibold as drawn (B_coachless): "Join a coach" and "Contact support" on one line each at 390 pt.
  actionText: { ...typography.bodyMd, fontFamily: 'Inter_600SemiBold', fontWeight: '600', textAlign: 'center' },
});
