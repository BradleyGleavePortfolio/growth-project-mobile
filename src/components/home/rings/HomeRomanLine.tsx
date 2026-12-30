/**
 * HomeRomanLine — Roman's one line on the rings Home (UI-1), over a hairline. The page's own top edge or the notice above it
 *   stands for the old upper hairline (HOME-C-M).
 *   - Coached: the existing holistic insight sentence (no new AI call; the UI-6
 *     daily brief redo revisits it) and "Ask Roman", which opens Roman chat,
 *     with what Roman is right under it (ROMAN-NOTICE-M).
 *   - Coachless (139-15: no Roman without a coach): Roman shown locked with the
 *     mockup's two lines. The tap opens Roman's existing lock screen (Join a
 *     coach), never a chat (owner 10-17: no dead tap); hidden while Roman chat
 *     is off, as for a coached client. The insights read is never made.
 */
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import { useTheme } from '../../../theme/ThemeProvider';
import { colors, typography } from '../../../theme/tokens';
import { featureFlags } from '../../../config/featureFlags';
import { useHolisticInsights } from '../../../hooks/useHolisticInsights';
import { TextLink } from '../../../ui';
import RomanAvatar from '../../roman/RomanAvatar';
import RomanDisclosure from '../../roman/RomanDisclosure';
import { ROMAN_DISCLOSURE } from '../../roman/romanVoice';
import { LockedRomanAvatar } from '../HomeHeaderActions';

export const ROMAN_LOCKED_TITLE = 'Roman works with a coach';
export const ROMAN_LOCKED_BODY = "Roman reads your rings with a coach's guidance. Your own logging stays open.";

export default function HomeRomanLine({ coached }: { coached: boolean }) {
  return coached ? <CoachedRomanLine /> : <LockedRomanLine />;
}

function LockedRomanLine() {
  const { semanticColors: sc } = useTheme();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  if (!featureFlags.romanChat) return null;
  return (
    <Pressable style={({ pressed }) => [styles.row, { borderColor: sc.border, opacity: pressed ? 0.85 : 1 }]}
      testID="home-roman-locked" accessibilityRole="button" accessibilityLabel={`${ROMAN_LOCKED_TITLE}. ${ROMAN_LOCKED_BODY}`}
      onPress={() => navigation.navigate('RomanChat')}>
      <LockedRomanAvatar />
      <View style={styles.text}>
        <Text style={[styles.title, { color: sc.textPrimary }]}>{ROMAN_LOCKED_TITLE}</Text>
        <Text style={[typography.bodySmall, { color: colors.graphite }]}>{ROMAN_LOCKED_BODY}</Text>
      </View>
    </Pressable>
  );
}

function CoachedRomanLine() {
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
  title: { ...typography.bodyMd, fontSize: 14, lineHeight: 22 },
  read: { ...typography.h2, fontStyle: 'italic', fontSize: 19, lineHeight: 26, letterSpacing: 0.2 },
});
