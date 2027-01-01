/**
 * The head of Roman's chat (ROMAN-CHAT, the owner's pick, 01-01): one row with Back, "Roman", small beside it what he is
 * (`ROMAN_NAME_NOTE`), and the past conversations. Those words are the one notice in the chat, where five stood. The head
 * stays in every state of the chat, for the client and the coach, over what rolls and with the keyboard up, so they can be
 * read at the start and at any moment after: never a state without them, never a second notice beside them
 * (`__tests__/romanRoomHead.phone.test.tsx`). A screen reader hears them with the name, before the chat and the box. Where
 * the letters are too large for one row the words stand under the name; nothing cuts them.
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ScreenTopBar } from '../../ui';
import RomanConversationsButton from '../../components/roman/RomanConversationsButton';
import { ROMAN_NAME_NOTE } from '../../components/roman/romanVoice';
import { spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

export default function RomanRoomHead({ onBack }: { onBack?: () => void }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  // The row is the heading, once: a Headline in it would be a second one inside the first, which a web page refuses.
  const name = (
    <View style={styles.name} accessible accessibilityRole="header" accessibilityLabel={`Roman, ${ROMAN_NAME_NOTE}`} testID="roman-chat-name">
      <Text maxFontSizeMultiplier={1.4} style={[typography.h2, { color: sc.textPrimary, textAlign: 'left' }, styles.roman]}>Roman</Text>
      <Text style={[styles.note, { color: sc.textMuted }]} testID="roman-chat-note">{ROMAN_NAME_NOTE}</Text>
    </View>
  );
  return (
    <View style={[styles.header, { borderBottomColor: sc.border }]}>
      <ScreenTopBar title={name} onBack={onBack} trailing={<RomanConversationsButton />} testID="roman-chat" />
    </View>
  );
}

const styles = StyleSheet.create({
  header: { paddingBottom: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  name: { alignSelf: 'stretch', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: spacing.sm },
  roman: { fontSize: 26, lineHeight: 33 },
  note: { ...typography.bodySmall, fontSize: 12, lineHeight: 16 },
});
