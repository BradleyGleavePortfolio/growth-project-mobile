/** Roman's face in a button or a line whose words name Roman already (ASK-ROMAN-WORDS-M): a screen reader passes over it. */
import React from 'react';
import { View } from 'react-native';
import RomanAvatar from './RomanAvatar';

export default function RomanFace({ size }: { size: number }) {
  return (
    <View testID="roman-face" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <RomanAvatar size={size} />
    </View>
  );
}
