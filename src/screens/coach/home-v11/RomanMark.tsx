/**
 * Roman's mark beside the asks and drafts a coach sees (RENEWAL3, ctx#149: K2's "Ask Roman to write", K3's sheet head, L2's
 * row button; the coach Home's Roman card; the check-in drafts): Roman's own face from the app's picture, round, in the thin
 * gold edge of Roman's portrait elsewhere. Never a letter (owner #ALM-E119, 12-20: "romans face everywhere").
 * Decorative: the button or header beside it names Roman, so the picture has no label and a screen reader skips it.
 */
import React from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { romanFaceAsset } from '../../../components/roman/romanAvatarAssets';
import { colors, forestPop } from '../../../theme/tokens';

const RING = 1.5;

/**
 * `size` is the face: 22 (the default) on K2's button, 24 on L2's row, 32 with a 2 pt deep gap on K3's head. The gold ring
 * sits outside the face and the gap. `r` was the letter's size: the callers still pass it, and nothing is drawn from it.
 */
export function RomanMark({ size = 22, gap = 0, testID = 'roman-mark' }: { size?: number; r?: number; gap?: number; testID?: string }) {
  const outer = size + 2 * (gap + RING);
  return (
    <View
      style={[rm.disc, { width: outer, height: outer, borderRadius: outer / 2 }]} testID={testID}
      accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
    >
      <Image source={romanFaceAsset('neutral')} style={{ width: size, height: size, borderRadius: size / 2 }} />
    </View>
  );
}
const rm = StyleSheet.create({
  // The deep circle draws the gap (K3's 0 0 0 2px #1C3023), and it is all that shows if the picture fails to load.
  disc: { backgroundColor: forestPop.deep, borderWidth: RING, borderColor: colors.romanAccent, alignItems: 'center', justifyContent: 'center' },
});
