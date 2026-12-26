/**
 * COACH-HOURS-PICK-M: what a press brought about, right over its button (Weekly availability, Time off). It is read once by a
 * screen reader, only what is new of it, and the page moves once, as it comes, as far as it must for it to be in sight.
 * After that the page belongs to the coach. `inPlace`: a line under its own row, which moves nothing.
 *
 * A phone tells a box its layout for another place too, so wheels or a window above a standing answer must not count:
 *   the first answer, late or not ......... new words in a higher box: looked at
 *   the same words after another press .... the page gives a new `key`: a first answer again
 *   the answer grows ...................... new words in a higher box: looked at
 *   new words that need no more room ...... in sight already: stays, now and when it is moved later
 *   wheels opened or closed, a window more  the same words, or the same height: stays
 *   it comes while a picker is open ....... `still`: stays, also once the picker is closed
 */
import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform, Text, View, type LayoutChangeEvent } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors as palette, spacing, typography } from '../../../theme/tokens';
import { bringInSight } from '../../../ui/pickers/PhonePicker';

export function PressAnswer({ text, bad = false, inPlace = false, still = false, testID }: {
  text: string; bad?: boolean; inPlace?: boolean; still?: boolean; testID?: string;
}) {
  const { colors } = useTheme();
  const box = useRef<View>(null);
  const said = useRef('');
  const seen = useRef({ text: '', height: 0 });
  useEffect(() => {
    const more = text.startsWith(said.current) ? text.slice(said.current.length).trim() : text;
    said.current = text;
    if (more && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(more); // Android reads the live region by itself
  }, [text]);
  const look = ({ nativeEvent }: LayoutChangeEvent) => {
    const { height } = nativeEvent.layout;
    const comes = text !== seen.current.text && height > seen.current.height;
    seen.current = { text, height };
    if (comes && !still) bringInSight(box.current);
  };
  return (
    <View ref={box} collapsable={false} onLayout={inPlace ? undefined : () => bringInSight(box.current)} style={inPlace && { marginTop: spacing.xs }}>
      <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, { color: bad ? colors.error : palette.graphite }]} testID={testID}>{text}</Text>
    </View>
  );
}
