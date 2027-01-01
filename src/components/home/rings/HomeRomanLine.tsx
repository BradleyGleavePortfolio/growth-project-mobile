/**
 * HomeRomanLine — Roman's one line on the rings Home (UI-1), over a hairline. The page's own top edge or the notice above it
 *   stands for the old upper hairline (HOME-C-M).
 *   For a client with a coach: "Ask Roman", which opens Roman chat, with what Roman is right under it (ROMAN-NOTICE-M);
 *   nothing while Roman chat is off. No server sentence stands here (HIDDEN-OUT-M). Home draws it for
 *   nobody else (139-15: no Roman without a coach): there the header shows Roman locked, and what a coach brings is said
 *   once, on the Join a coach card (FIRST-WEEK-M).
 */
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { featureFlags } from '../../../config/featureFlags';
import { TextLink } from '../../../ui';
import RomanAvatar from '../../roman/RomanAvatar';
import RomanDisclosure from '../../roman/RomanDisclosure';
import { ROMAN_DISCLOSURE } from '../../roman/romanVoice';

export default function HomeRomanLine() {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  if (!featureFlags.romanChat) return null;
  return (
    <View style={[styles.row, { borderColor: sc.border }]} testID="home-roman-line">
      <RomanAvatar size={28} />
      <View style={styles.text}>
        <TextLink label="Ask Roman" tone="accent" size="small" underline={false} align="start" testID="home-ask-roman" style={styles.ask}
          accessibilityLabel={`Ask Roman. ${ROMAN_DISCLOSURE}`} onPress={() => navigation.navigate('RomanChat')} />
        <RomanDisclosure inLabel style={styles.what} />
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
  // The link is 44 tall with a 4 pt inset: its first letter stands at the column's edge, on the avatar's middle line.
  ask: { marginLeft: -4, marginVertical: -8 },
  what: { marginTop: -1 }, // close under the link, whose own room ends here
});
