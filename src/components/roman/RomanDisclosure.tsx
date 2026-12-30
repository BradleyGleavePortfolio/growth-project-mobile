/**
 * ROMAN-NOTICE-M (owner 12-30): what Roman is, in one small quiet text, two short sentences on two lines. It stands at every
 * door to Roman, right under the words that are tapped, and under the title of the chat for as long as the chat is open.
 * The words have one place, `ROMAN_DISCLOSURE` in romanVoice.ts. A screen reader hears them once: by themselves where this
 * stands on a page, and in the button's own label where it stands in a button (a label takes the place of what is inside).
 * A new door without it turns `src/__tests__/romanDisclosure.guard.test.ts` red.
 */
import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { ROMAN_DISCLOSURE_LINES } from './romanVoice';

/** `color`: on a ground of its own (the builder's green strip); the muted ink of the page otherwise. */
export default function RomanDisclosure({ color, style }: { color?: string; style?: StyleProp<TextStyle> }) {
  const { semanticColors: sc } = useTheme();
  return <Text testID="roman-disclosure" style={[s.line, { color: color ?? sc.textMuted }, style]}>{ROMAN_DISCLOSURE_LINES}</Text>;
}

const s = StyleSheet.create({ line: { ...typography.bodySmall, fontSize: 13, lineHeight: 18 } });
