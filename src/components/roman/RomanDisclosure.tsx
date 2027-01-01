/**
 * ROMAN-NOTICE-M (owner 12-30): what Roman is, in one small quiet text, two short sentences on two lines. It stands at every
 * door to Roman, right under the words that are tapped. In the chat `ROMAN_NAME_NOTE` stands beside Roman's name
 * instead (ROMAN-CHAT, RomanRoomHead); on his pages without that head the first sentence alone (`short`).
 * The words have one place, `ROMAN_DISCLOSURE` in romanVoice.ts. A screen reader hears them once and before the tap: in the own
 * label of the button or field they belong to, and by themselves where there is none.
 * `src/__tests__/romanDisclosure.guard.test.ts` counts the doors it can find and says which kinds it cannot.
 */
import React from 'react';
import { StyleSheet, Text, type StyleProp, type TextStyle } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { typography } from '../../theme/tokens';
import { ROMAN_DISCLOSURE_LINES, ROMAN_IS_AI } from './romanVoice';

const UNHEARD = { accessible: false, importantForAccessibility: 'no' } as const; // iPhone, Android
/**
 * `color`: on a ground of its own (the builder's green strip); the muted ink of the page otherwise.
 * `inLabel`: the button or field beside it says the words in its label, so a screen reader passes this text by. In a button that is so by itself.
 * `short`: the first sentence alone, the one notice of a page: Your path (under the box, at the foot of a saved answer) and the locked page.
 */
export default function RomanDisclosure({ color, inLabel, short, style }: { color?: string; inLabel?: boolean; short?: boolean; style?: StyleProp<TextStyle> }) {
  const { semanticColors: sc } = useTheme();
  return <Text testID="roman-disclosure" {...(inLabel ? UNHEARD : null)} style={[s.line, { color: color ?? sc.textMuted }, style]}>{short ? ROMAN_IS_AI : ROMAN_DISCLOSURE_LINES}</Text>;
}

const s = StyleSheet.create({ line: { ...typography.bodySmall, fontSize: 13, lineHeight: 18 } });
