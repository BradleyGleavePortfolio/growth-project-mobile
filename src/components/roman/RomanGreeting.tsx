/**
 * RomanGreeting — the FACE+VOICE launch state for an empty Roman chat.
 *
 * Operator rule (P0 if violated): Roman's face renders with every Roman-voiced
 * string. Here RomanAvatar (neutral) sits beside the launch line so the voice
 * is never disembodied. RomanAvatar is the
 * existing Community component (reused, not forked — brief lane rule); it paints
 * the bundled brand face offline on first frame.
 *
 * Emotional target (DESIGN_INTELLIGENCE §5.1 step 1): the user should leave this
 * screen feeling WELCOMED and in capable hands — not "informed".
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import RomanAvatar from './RomanAvatar';
import { romanGreeting, romanHello, romanLaunchLine, type RomanGreetingSurface } from './romanVoice';
import { spacing, typography } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

export interface RomanGreetingProps {
  /** Host surface — selects the client vs coach greeting register (U1). */
  surface: RomanGreetingSurface;
  /** True when Roman has no prior history, so the §2.1 intro is shown (U1). */
  isFirstOpen: boolean;
  firstName?: string | null;
  /** Local hour for the time-of-day greeting (tests pass it). */
  hour?: number;
  /**
   * ROMAN-CHAT: how tall the page over the chips is. With the keyboard up, too little for the whole greeting: its first
   * words alone. Too little for those: nothing, until the keyboard is down. So no part of it is ever cut. With the keyboard
   * down, or not given: the whole greeting, and the page rolls.
   */
  room?: number;
  testID?: string;
}

/**
 * B30 / prototype 69 launch state: Roman's whole portrait (B27: never
 * cropped) beside one serif line. Client: the greeting and what Roman can
 * explain with the client's own numbers; coach: the coach register.
 */
export default function RomanGreeting({
  surface,
  isFirstOpen,
  firstName,
  hour = new Date().getHours(),
  room,
  testID,
}: RomanGreetingProps): React.ReactElement | null {
  const { semanticColors: c } = useTheme();
  const line =
    surface === 'client'
      ? romanLaunchLine({ surface, isFirstOpen, firstName, hour })
      : romanGreeting({ surface, isFirstOpen, firstName });
  const hello = romanHello({ firstName, hour });
  const short = line.startsWith(hello) ? hello : line.slice(0, line.indexOf('.') + 1);
  // How tall each form was drawn, at this width and letter size. One not drawn yet is tried.
  const { width, fontScale } = useWindowDimensions();
  const typing = useTyping();
  const [tall, setTall] = useState<Record<string, number>>({});
  const at = (words: string) => `${width} ${fontScale} ${words}`;
  const shown = room === undefined || !typing ? line : [line, short].find((words) => (tall[at(words)] ?? 0) <= room);
  if (shown === undefined) return null;
  const drawn = at(shown);
  return (
    <View
      key={shown}
      style={styles.container}
      onLayout={({ nativeEvent: { layout } }) => setTall((t) => (t[drawn] === layout.height ? t : { ...t, [drawn]: layout.height }))}
      testID={testID}
    >
      <RomanAvatar crop="neutral" size={40} testID="roman-greeting-avatar" />
      <Text style={[styles.line, { color: c.textPrimary }]} accessibilityRole="text">
        {shown}
      </Text>
    </View>
  );
}

/** Where the greeting's words begin: a line under them stands on the same edge. */
export const ROMAN_GREETING_INSET = spacing.xl + 40 + spacing.md;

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

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
  },
  line: {
    // Serif reading text, as Roman's replies (19 on 28, over the 1.2x floor).
    fontFamily: typography.h2.fontFamily,
    fontSize: 19,
    lineHeight: 28,
    letterSpacing: 0.2,
    flex: 1,
    paddingTop: 4,
  },
});
