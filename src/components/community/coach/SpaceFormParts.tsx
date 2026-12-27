/**
 * What a space's form pages and sheets share (COACH-SPACE-SETTINGS-M: Space settings, Posting, Who has access, Add a
 * client, Invite link): the drawn signs, the top bar and the one button at the foot.
 */
import React from 'react';
import { ActivityIndicator, Platform, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import HapticPressable from '../../HapticPressable';
import { forestPop as fp, layout, lightTokens, radius } from '../../../theme/tokens';

/** The line signs of the picked drawings (C6CHAT-S-V2): a 24-unit outline at stroke 1.75, sized and coloured by the
 * caller. Each stands beside its own words or in a button with a spoken name, so none is spoken itself. */
const GLYPHS = {
  eye: <><Path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><Circle cx="12" cy="12" r="3" /></>,
  mega: <><Path d="M4 10v4a1 1 0 0 0 1 1h2l5 4V5L7 9H5a1 1 0 0 0-1 1z" /><Path d="M16 9a4 4 0 0 1 0 6" /></>,
  people: <><Circle cx="9" cy="9" r="3.2" /><Path d="M3.5 19a5.5 5.5 0 0 1 11 0" /><Circle cx="16.5" cy="9.5" r="2.6" /><Path d="M15.5 14.2A4.6 4.6 0 0 1 21 19" /></>,
  box: <><Path d="M4 8l8-4 8 4v8l-8 4-8-4z" /><Path d="M4 8l8 4 8-4M12 12v8" /></>,
  globe: <><Circle cx="12" cy="12" r="8.5" /><Path d="M3.5 12h17M12 3.5c2.5 2.6 3.6 5.4 3.6 8.5S14.5 17.9 12 20.5C9.5 17.9 8.4 15.1 8.4 12S9.5 6.1 12 3.5z" /></>,
  link: <><Path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><Path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></>,
  copy: <><Rect x="8" y="8" width="11" height="11" rx="2" /><Path d="M5 15V6a1 1 0 0 1 1-1h9" /></>,
  share: <><Path d="M12 4v11M8 8l4-4 4 4" /><Path d="M6 12v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6" /></>,
  refresh: <><Path d="M19 12a7 7 0 1 1-2.1-5" /><Path d="M19 4v4h-4" /></>,
  search: <><Circle cx="11" cy="11" r="6.5" /><Path d="m16 16 4.5 4.5" /></>,
  check: <Path d="m5 12.5 4.5 4.5L19 7.5" />,
  plus: <Path d="M12 5v14M5 12h14" />,
  chevL: <Path d="m15 5-7 7 7 7" />,
  arrowL: <Path d="M20 12H5M11 6l-6 6 6 6" />,
  chevR: <Path d="m9 5 7 7-7 7" />,
};
export type SpaceGlyphName = keyof typeof GLYPHS | 'more';

export function SpaceGlyph({ name, size, color }: { name: SpaceGlyphName; size: number; color: string }): React.ReactElement {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round"
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`glyph-${name}`}>
      {name === 'more' ? [5.5, 12, 18.5].map((x) => <Circle key={x} cx={x} cy="12" r="1.2" fill={color} />) : GLYPHS[name]}
    </Svg>
  );
}

/** The caret of these pages' boxes is forest, as drawn (iPhone's own is blue). Android takes it by itself: its
 * selectionColor would paint marked words over in solid forest. */
export const CARET = Platform.OS === 'ios' ? { selectionColor: fp.forest } : { cursorColor: fp.forest };

/** The top bar of a space's form pages (GOAL 13): 52 tall on the page colour. Back is the phone's own sign, a chevron on
 * iPhone and an arrow on Android; the title stands in the middle on iPhone, at the left on Android. */
export function SettingsBar({ title, onBack, testID }: { title: string; onBack: () => void; testID: string }): React.ReactElement {
  const ios = Platform.OS === 'ios';
  return (
    <View style={s.bar}>
      <HapticPressable intent="light" onPress={onBack} accessibilityRole="button" accessibilityLabel="Back" style={s.barButton} testID={`${testID}-back`}>
        <SpaceGlyph name={ios ? 'chevL' : 'arrowL'} size={24} color={fp.forest} />
      </HapticPressable>
      <Text style={[s.barTitle, ios ? s.middle : s.left]} accessibilityRole="header" testID={`${testID}-title`}>{title}</Text>
      <View style={s.barButton} />
    </View>
  );
}

/** The one button at the foot of a form page (GOAL 13): 52 tall, corner 12, 16 from the sides and 16 above the phone's
 * edge, its label 600 (PrimaryButton is 54 with a 500 label, and Screen's footer stands 24 and 8 away). */
export function SaveButton({ disabled, loading, onPress, testID }: { disabled: boolean; loading: boolean; onPress: () => void; testID: string }): React.ReactElement {
  const off = disabled || loading;
  return (
    <HapticPressable intent="light" onPress={onPress} disabled={off} accessibilityRole="button" accessibilityLabel="Save changes"
      accessibilityState={{ disabled: off, busy: loading }} containerStyle={s.saveBox} style={[s.save, disabled && s.saveOff]} testID={testID}>
      {loading ? <ActivityIndicator color={disabled ? lightTokens.textOnDisabled : fp.onDeep} testID={`${testID}-spinner`} />
        : <Text style={[s.saveText, disabled && s.saveTextOff]} maxFontSizeMultiplier={1.6}>Save changes</Text>}
    </HapticPressable>
  );
}

const s = StyleSheet.create({
  // Straight under the clock, as drawn: the 52 hold the breathing room that Screen adds above a header.
  bar: { minHeight: 52, marginTop: -layout.statusBarGap, flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 2, paddingHorizontal: 8, paddingBottom: 6 },
  barButton: { width: layout.touchMin, minHeight: layout.touchMin, justifyContent: 'center', alignItems: 'center' },
  barTitle: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 17, lineHeight: 21, color: fp.ink },
  middle: { textAlign: 'center' },
  left: { textAlign: 'left', paddingLeft: 4 },
  saveBox: { marginHorizontal: 16 - layout.gutter, marginBottom: 16 - layout.footerBottomGap },
  save: { minHeight: 52, borderRadius: radius.button, alignItems: 'center', justifyContent: 'center', paddingVertical: 12, paddingHorizontal: 16, backgroundColor: fp.forest },
  saveOff: { backgroundColor: lightTokens.disabledBg },
  saveText: { fontFamily: 'Inter_600SemiBold', fontSize: 16, lineHeight: 21, color: fp.onDeep, textAlign: 'center' },
  saveTextOff: { color: lightTokens.textOnDisabled },
});
