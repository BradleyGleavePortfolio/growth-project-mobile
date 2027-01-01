/**
 * The head of Roman's chat: the bar with Back, and the title. What Roman is stands under the box (ROMAN-CHAT, RomanChatLine),
 * so nothing is under the title any more. The title stands in the bar while one types, under a crisis reply (`urgent`), whose
 * buttons want the room, and where the glass is short for the letters (the smallest phones with large text, most phones at
 * 200 percent): so the chat can be read, and the chips and the box stay whole.
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Headline, ScreenTopBar } from '../../ui';
import RomanConversationsButton from '../../components/roman/RomanConversationsButton';
import { spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

/** Under this many points, counted in letters of normal size, a title over the chat would leave too little of it to read. */
const TO_READ = 440;

/** Whether the keyboard is up. An iPhone says it before the keyboard moves and after; Android says only the second. */
export function useTyping(): boolean {
  const [up, setUp] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const subs = [
      ...(['keyboardWillShow', 'keyboardDidShow'] as const).map((name) => Keyboard.addListener(name, () => setUp(true))),
      ...(['keyboardWillHide', 'keyboardDidHide'] as const).map((name) => Keyboard.addListener(name, () => setUp(false))),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, []);
  return up;
}

export default function RomanRoomHead({ onBack, typing, urgent = false }: { onBack?: () => void; typing: boolean; urgent?: boolean }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const inBar = typing || urgent || height / fontScale < TO_READ;
  return (
    <View style={[styles.header, { borderBottomColor: sc.border }]}>
      <ScreenTopBar title={inBar ? <Headline level="h3">Roman</Headline> : undefined} onBack={onBack} trailing={<RomanConversationsButton />} testID="roman-chat" />
      {inBar ? null : <View style={styles.titleBlock}><Headline level="h1">Roman</Headline></View>}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  titleBlock: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.lg },
});
