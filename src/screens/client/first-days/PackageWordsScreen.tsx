/** THIRTY-DAYS: what a package says, in the coach's own words and nothing of the app's, for its client and for the coach. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import { FirstDaysTop, Quiet } from '../../../components/firstDays/FirstDaysParts';
import { useTheme } from '../../../theme/ThemeProvider';
import { layout, spacing, typography } from '../../../theme/tokens';
import { Screen } from '../../../ui';

export type PackageWordsParams = { PackageWords: { name: string; words: string | null; coach?: boolean } };

export default function PackageWordsScreen() {
  const { name, words, coach } = useRoute<RouteProp<PackageWordsParams, 'PackageWords'>>().params;
  const navigation = useNavigation();
  const ink = { color: useTheme().semanticColors.textPrimary };
  const said = words?.trim();
  return (
    <Screen edges={['bottom']} contentStyle={s.content} testID="package-words">
      <FirstDaysTop coach={coach} eyebrow={coach ? 'What your package says' : 'Your plan'} title={name} onBack={() => navigation.goBack()} />
      <View style={s.words}>{said ? <Text style={[typography.body, ink]} selectable>{said}</Text> : <Quiet>{coach ? 'Nothing is written there yet. You can add it in Money, under Packages.' : 'Nothing is written there yet. Ask your coach.'}</Quiet>}</View>
    </Screen>
  );
}

const s = StyleSheet.create({
  content: { paddingBottom: spacing.xl },
  words: { paddingTop: layout.gutter },
});
