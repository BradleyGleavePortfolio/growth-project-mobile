/**
 * COACH-HOURS-PICK-M: what a press brought about, right over its button (Weekly availability, Time off). It is read once by a
 * screen reader, only what is new of it, and the page moves as far as it must for it to be in sight. `inPlace`: a line
 * under its own row, which moves nothing.
 */
import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Platform, Text, View } from 'react-native';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors as palette, spacing, typography } from '../../../theme/tokens';
import { bringInSight } from '../../../ui/pickers/PhonePicker';

export function PressAnswer({ text, bad = false, inPlace = false, testID }: { text: string; bad?: boolean; inPlace?: boolean; testID?: string }) {
  const { colors } = useTheme();
  const box = useRef<View>(null);
  const said = useRef('');
  const seen = useRef('');
  // Once for each text: a phone sends onLayout also when only the place of the box is another one.
  const look = () => { if (seen.current !== text) { seen.current = text; bringInSight(box.current); } };
  useEffect(() => {
    const more = text.startsWith(said.current) ? text.slice(said.current.length).trim() : text;
    said.current = text;
    if (more && Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(more); // Android reads the live region by itself
  }, [text]);
  return (
    <View ref={box} collapsable={false} onLayout={inPlace ? undefined : look} style={inPlace && { marginTop: spacing.xs }}>
      <Text accessibilityLiveRegion="polite" style={[typography.bodySmall, { color: bad ? colors.error : palette.graphite }]} testID={testID}>{text}</Text>
    </View>
  );
}
