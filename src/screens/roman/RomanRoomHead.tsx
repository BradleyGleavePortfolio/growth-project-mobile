/**
 * The head of Roman's chat: the bar with Back, the title, the overline and what Roman is (ROMAN-NOTICE-M), which stands
 * there for as long as the chat is open. Where the glass has too little room for the letters (the smallest phones with
 * large text, and most phones with large text while the keyboard is up) the title stands in the bar and the overline goes,
 * so that the box one writes in stays whole; and while one types there, what Roman is goes too, until the keyboard is down.
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, useWindowDimensions, View } from 'react-native';
import { Headline, Overline, ScreenTopBar } from '../../ui';
import RomanConversationsButton from '../../components/roman/RomanConversationsButton';
import RomanDisclosure from '../../components/roman/RomanDisclosure';
import { spacing } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

/** Under this many points over the keyboard, counted in letters of normal size, the whole head would push the box away. */
const ROOM = 350;

export default function RomanRoomHead({ onBack, overline }: { onBack?: () => void; overline: string }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const { height, fontScale } = useWindowDimensions();
  const [keyboard, setKeyboard] = useState(() => (Keyboard.isVisible() ? Keyboard.metrics()?.height ?? 0 : 0));
  useEffect(() => {
    // An iPhone says it before the keyboard moves and after; Android says only the second.
    const subs = [
      ...(['keyboardWillShow', 'keyboardDidShow'] as const).map((name) => Keyboard.addListener(name, (e) => setKeyboard(e?.endCoordinates?.height ?? 0))),
      ...(['keyboardWillHide', 'keyboardDidHide'] as const).map((name) => Keyboard.addListener(name, () => setKeyboard(0))),
    ];
    return () => subs.forEach((sub) => sub.remove());
  }, []);
  const small = (height - keyboard) / fontScale < ROOM;
  return (
    <View style={[styles.header, { borderBottomColor: sc.border }]}>
      <ScreenTopBar title={small ? <Headline level="h3">Roman</Headline> : undefined} onBack={onBack} trailing={<RomanConversationsButton />} testID="roman-chat" />
      {small && keyboard > 0 ? null : (
        <View style={styles.titleBlock}>
          {small ? null : <Headline level="h1">Roman</Headline>}
          {small ? null : <Overline testID="roman-chat-overline">{overline}</Overline>}
          <RomanDisclosure />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { borderBottomWidth: StyleSheet.hairlineWidth },
  titleBlock: { paddingHorizontal: spacing.xl, paddingTop: spacing.sm, paddingBottom: spacing.lg, gap: spacing.xs },
});
