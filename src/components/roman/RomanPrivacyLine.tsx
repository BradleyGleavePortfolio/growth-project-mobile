/**
 * "Sam never sees this chat." (CHAT-OPEN): who reads along, said in Roman's own chat, once: small under his greeting while
 * the client has asked nothing yet. It stood on the list with the coach and Roman that Home opened until one tap was enough.
 * lib/romanCrisisSentence.ts decides what of it is true; a tap opens Your conversations with Roman, which says the whole.
 * Nothing while that, the coach's name or the chat with the coach is being read, while the keyboard needs the room, and for
 * whoever has no coach. A closed chat with the coach names nobody (FR-880), as does a name that cannot be read.
 */
import React, { useContext } from 'react';
import { StyleSheet, Text } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { QueryClientContext } from '@tanstack/react-query';
import HapticPressable from '../HapticPressable';
import { useMyCoachName } from '../../hooks/useCommunity';
import { useCoachChatClosed } from '../../hooks/useCoachChatClosed';
import { useCurrentUser } from '../../hooks/useCurrentUser';
import { romanPrivacyText, useCoachAlert } from '../../lib/romanCrisisSentence';
import { ROMAN_CHATS_COPY } from '../../screens/settings/romanChatsCopy';
import { atStart, firstNameOrNull, YOUR_COACH } from '../../utils/userName';
import { layout, spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';
import { ROMAN_GREETING_INSET, useTyping } from './RomanGreeting';

export default function RomanPrivacyLine(): React.ReactElement | null {
  // Read directly, as RomanConversationsButton does: the chat also draws where neither stands (tests, previews).
  const navigation = useContext(NavigationContext);
  const reads = useContext(QueryClientContext);
  return navigation && reads ? <Line onPress={() => navigation.navigate('RomanConversations')} /> : null;
}

function Line({ onPress }: { onPress: () => void }): React.ReactElement | null {
  const { semanticColors: sc } = useTheme();
  const coachId = useCurrentUser()?.coach_id;
  const coach = useMyCoachName(coachId);
  const chat = useCoachChatClosed(coachId);
  const alert = useCoachAlert();
  const typing = useTyping();
  if (!coachId || !coach.settled || !chat.known || typing) return null;
  const who = (chat.closed ? null : firstNameOrNull(coach.name)) ?? atStart(YOUR_COACH);
  const words = romanPrivacyText(`${who} never sees this chat.`, alert);
  if (!words) return null;
  return (
    <HapticPressable intent="light" onPress={onPress} accessibilityRole="button" accessibilityLabel={words} accessibilityHint={ROMAN_CHATS_COPY.entryHint} style={styles.line} testID="roman-privacy">
      <Text style={[styles.words, { color: sc.textMuted }]}>{words}</Text>
    </HapticPressable>
  );
}

const styles = StyleSheet.create({
  line: { minHeight: layout.touchMin, justifyContent: 'center', paddingVertical: spacing.md, paddingLeft: ROMAN_GREETING_INSET, paddingRight: spacing.xl },
  words: { ...typography.bodySmall, fontSize: 13, lineHeight: 18 },
});
