/**
 * ROMAN-CHAT (the owner, 01-01): the one notice in Roman's chat, where five stood: a small quiet line under the box one
 * writes in, for the client and the coach. It stands at the foot of every state of the page, also while one types, under a
 * crisis reply, without a signal and on the locked page: so what Roman is can be read at the start and at any moment after.
 * Never a second notice beside it, never a state without it (`screens/roman/__tests__/romanChatLine.phone.test.tsx`). The
 * doors outside the chat have RomanDisclosure. One line on a phone 360 wide; large letters turn it, nothing cuts it.
 */
import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { useTheme } from '../../theme/ThemeProvider';
import { spacing, typography } from '../../theme/tokens';
import { ROMAN_CHAT_LINE } from './romanVoice';
import { UNHEARD } from './RomanDisclosure';

/** `inLabel`: the box over it says the words in its label, so a screen reader hears them once, before the first word is typed. */
export default function RomanChatLine({ color, inLabel }: { color?: string; inLabel?: boolean }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  return <Text testID="roman-chat-line" {...(inLabel ? UNHEARD : null)} style={[s.line, { color: color ?? sc.textMuted }]}>{ROMAN_CHAT_LINE}</Text>;
}

// It reaches 8 points over the page's gutter on both sides: 316 points of letters want more than the 312 between the gutters of a phone 360 wide.
const s = StyleSheet.create({ line: { ...typography.bodySmall, fontSize: 12, lineHeight: 16, textAlign: 'center', marginHorizontal: -spacing.sm } });
