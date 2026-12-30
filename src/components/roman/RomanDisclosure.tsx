/**
 * ROMAN-NOTICE-M (owner 12-30): what Roman is, in one small quiet text, two short sentences on two lines. It stands at every
 * door to Roman, right under the words that are tapped, and under the title of the chat for as long as the chat is open.
 * The words have one place, `ROMAN_DISCLOSURE` in romanVoice.ts. A screen reader hears them once and before the tap: in the own
 * label of the button or field they belong to, and by themselves where there is none (the chat, whose box comes after them).
 * `src/__tests__/romanDisclosure.guard.test.ts` counts the doors it can find and says which kinds it cannot.
 */
import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { ROMAN_DISCLOSURE_LINES } from './romanVoice';

const UNHEARD = { accessible: false, importantForAccessibility: 'no' } as const; // iPhone, Android
/**
 * `color`: on a ground of its own (the builder's green strip); the muted ink of the page otherwise.
 * `inLabel`: the button or field beside it says the words in its label, so a screen reader passes this text by. In a button that is so by itself.
 */
export default function RomanDisclosure({ color, inLabel, style }: { color?: string; inLabel?: boolean; style?: StyleProp<TextStyle> }) {
  const { semanticColors: sc } = useTheme();
  return <Text testID="roman-disclosure" {...(inLabel ? UNHEARD : null)} style={[s.line, { color: color ?? sc.textMuted }, style]}>{ROMAN_DISCLOSURE_LINES}</Text>;
}

const s = StyleSheet.create({ line: { ...typography.bodySmall, fontSize: 13, lineHeight: 18 } });
