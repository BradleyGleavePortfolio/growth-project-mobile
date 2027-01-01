/**
 * HomeRomanLine — Roman's one line on the rings Home (UI-1), over a hairline. The page's own top edge or the notice above it
 *   stands for the old upper hairline (HOME-C-M).
 *   For a client with a coach: the existing holistic insight sentence (no new AI call; the UI-6 daily brief redo revisits
 *   it) and "Ask Roman", which opens Roman chat, with what Roman is right under it (ROMAN-NOTICE-M). Home draws it for
 *   nobody else (139-15: no Roman without a coach): there the header shows Roman locked, and what a coach brings is said
 *   once, on the Join a coach card (FIRST-WEEK-M).
 */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { typography } from '../../../theme/tokens';
import { featureFlags } from '../../../config/featureFlags';
import { useHolisticInsights } from '../../../hooks/useHolisticInsights';
import { TextLink } from '../../../ui';
import RomanAvatar from '../../roman/RomanAvatar';
import RomanDisclosure from '../../roman/RomanDisclosure';
import { ROMAN_DISCLOSURE } from '../../roman/romanVoice';

export default function HomeRomanLine() {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { data } = useHolisticInsights();
  const sentence = data?.status === 'ok' ? data.insights[0]?.text?.trim() ?? '' : '';
  if (!sentence && !featureFlags.romanChat) return null;
  return (
    <View style={[styles.row, { borderColor: sc.border }]} testID="home-roman-line">
      <RomanAvatar size={28} />
      <View style={styles.text}>
        {sentence ? <Text style={[styles.read, { color: sc.textPrimary }]} testID="home-roman-sentence">{sentence}</Text> : null}
        {featureFlags.romanChat ? (
          <>
            <TextLink label="Ask Roman" tone="accent" size="small" underline={false} align="start" testID="home-ask-roman" style={[styles.ask, sentence ? null : styles.askAlone]}
              accessibilityLabel={`Ask Roman. ${ROMAN_DISCLOSURE}`} onPress={() => navigation.navigate('RomanChat')} />
            <RomanDisclosure inLabel style={styles.what} />
          </>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row', alignItems: 'flex-start', paddingBottom: 16, marginTop: 24,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  text: { flex: 1, minWidth: 0, marginLeft: 12 },
  // The link is 44 tall with a 4 pt inset: its first letter stands under the sentence's, and the space below it is the row's.
  ask: { marginLeft: -4, marginBottom: -8 },
  askAlone: { marginTop: -8 }, // no sentence: on the avatar's middle line
  what: { marginTop: -1 }, // close under the link, whose own room ends here
  read: { ...typography.h2, fontStyle: 'italic', fontSize: 19, lineHeight: 26, letterSpacing: 0.2 },
});
