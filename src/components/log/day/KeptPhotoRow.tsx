/**
 * FOOD-PHOTO-M: the photo of a meal that the Add sheet keeps for the next food (mealPhoto.ts), over the search box: the
 * picture, what happens with it, and Remove. It stands from the pick on, while the upload still runs, and goes when a food
 * took it, when it is removed and when its upload fails.
 */
import React from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { TextLink } from '../../../ui';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, radius, typography } from '../../../theme/tokens';
import { dropMealPhoto, PHOTO_READY, useKeptMealPhoto } from '../../../utils/log/mealPhoto';

/** `alone`: nothing stands over it (a search is typed, so the tools are away). */
export default function KeptPhotoRow({ alone }: { alone: boolean }): React.ReactElement | null {
  const { semanticColors: sc } = useTheme();
  const uri = useKeptMealPhoto();
  if (!uri) return null;
  return (
    <View style={[s.row, alone && s.alone]} testID="kept-photo">
      <Image source={{ uri }} style={s.photo} resizeMode="cover" accessible={false} accessibilityIgnoresInvertColors testID="kept-photo-image" />
      <Text style={[s.words, { color: sc.textPrimary }]}>{PHOTO_READY}</Text>
      <TextLink label="Remove" tone="accent" size="small" onPress={dropMealPhoto} style={s.remove} />
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: layout.gutter, marginBottom: 12 },
  alone: { marginTop: 12, marginBottom: 0 }, // the search box brings its own 12 there
  photo: { width: 48, height: 48, borderRadius: radius.input },
  words: { ...typography.bodySmall, lineHeight: 20, flex: 1, minWidth: 0 },
  remove: { marginRight: -4 }, // the link's own room at its right: the word ends on the page's margin
});
