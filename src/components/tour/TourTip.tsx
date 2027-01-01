/**
 * TourTip - Roman's one card at the top of a page, the first time the client opens it (TOUR-CARDS-C-M; sheet 49, panels
 * 5 to 12). It stands in the page and scrolls with it: it covers nothing and blocks no tap. `<TourTip id="train" page={...} />`
 * is all a page writes; the words are in tour/tourTips.ts, what was seen or skipped in tour/tourStore.ts.
 *
 * Nothing moves under a finger. The card is there with the first of the page's content or not at all on this visit, so
 * an answer of the account that comes late waits for the next one. The sentence stays as it was when the card came up.
 * A page that was left scrolled down stands at its top as the card opens, or nobody would see it and it would count as seen.
 */
import React, { createContext, useContext, useEffect, useLayoutEffect, useState, type RefObject } from 'react';
import { Animated, StyleSheet, Text, View, type ScrollView, type StyleProp, type ViewStyle } from 'react-native';
import { useIsFocused, useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import RomanAvatar from '../roman/RomanAvatar';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { useTheme } from '../../theme/ThemeProvider';
import { layout, radius, typography } from '../../theme/tokens';
import { PrimaryButton, TextLink } from '../../ui/buttons/PrimaryButton';
import { StyleCSheet } from '../../ui/layout/StyleCPage';
import { closeTip, leaveTip, showTip, skipTour, storyDue, useTourStore } from '../../tour/tourStore';
import { TIP_IDS, tourTips, type TipId, type TipReader } from '../../tour/tourTips';

export const TIP_FADE_MS = 180;

/** Who reads, from TourHost: null until the client is known, undefined where no host stands and no tip shows. */
export const TipReaderContext = createContext<TipReader | null | undefined>(undefined);

interface Props {
  id: TipId;
  /** What the page scrolls in, given in its loading state too: it goes to its top as the tip opens, and for nothing else. */
  page: RefObject<ScrollView | null>;
  /** Something else on the page goes first. A tip that is due stays away and does not count as seen; it opens as soon as this ends. */
  waits?: boolean;
  /** The room around the card; the gutter is the page's own. */
  style?: StyleProp<ViewStyle>;
}

export default function TourTip(props: Props): React.ReactElement | null {
  const who = useContext(TipReaderContext);
  return who === undefined ? null : <Tip {...props} who={who} />;
}

function Tip({ id, page, waits = false, style, who }: Props & { who: TipReader | null }): React.ReactElement | null {
  // False as well once another page is pushed over this one, or its tab is left.
  const inFront = useIsFocused();
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const line = useTourStore((s) => {
    if (s.open === id) return s.line;
    if (!inFront || s.visit === id || !who || s.skipped || s.fresh || s.seen.includes(id)) return null;
    if (storyDue(s)) return null; // Roman's three pages come first (TourHost)
    // A copy on the phone may be older than a Skip on another one; "Show the tips again" was tapped on this one.
    if (!s.answered && !s.unsent.restart) return null;
    if (id === 'home' && !TIP_IDS.some((other) => other !== 'home' && s.seen.includes(other))) return null;
    return tourTips[id](who);
  });
  const held = waits && line !== null;
  useLayoutEffect(() => {
    if (!inFront || held || useTourStore.getState().visit === id) return;
    showTip(id, line);
    if (line !== null) page.current?.scrollTo({ y: 0, animated: false }); // null while the page itself is new: it is at its top
    // Not taken off with the card: a page that is on its skeleton when the client leaves has no card then.
    const off = navigation.addListener('blur', () => {
      off();
      leaveTip(id);
    });
  }, [inFront, held, id, line, navigation, page]);
  return line === null || held ? null : <Card id={id} line={line} style={style} />;
}

function Card({ id, line, style }: { id: TipId; line: string; style?: StyleProp<ViewStyle> }): React.ReactElement {
  const { semanticColors: sc } = useTheme();
  const reduced = useReducedMotion();
  const [asking, setAsking] = useState(false);
  // Drawn again in the middle of a visit (another day on Food): it stands there already, so no second fade.
  const [fade] = useState(() => new Animated.Value(useTourStore.getState().open === id ? 1 : 0));
  useEffect(() => {
    if (reduced) fade.setValue(1);
    else Animated.timing(fade, { toValue: 1, duration: TIP_FADE_MS, useNativeDriver: true }).start();
  }, [fade, reduced]);
  return (
    <Animated.View
      testID={`tour-tip-${id}`}
      style={[styles.card, { backgroundColor: sc.surface.forestBand, borderColor: sc.data.frameOnDark, opacity: fade }, style]}
    >
      <View style={styles.from}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"><RomanAvatar size={28} /></View>
        <Text accessibilityRole="header" accessibilityLabel="From Roman" style={[styles.name, { color: sc.textOnMastheadMuted }]}>From Roman</Text>
      </View>
      <Text style={[styles.line, { color: sc.textOnAccent }]}>{line}</Text>
      {/* "Got it" comes first for a screen reader and stands at the right. Large text puts the two under each other. */}
      <View style={styles.foot}>
        <PrimaryButton label="Got it" tone="cream" haptic={false} onPress={() => closeTip(id)} style={styles.gotIt} testID="tour-tip-ok" />
        <TextLink label="Skip tips" tone="onForest" size="small" onPress={() => setAsking(true)} style={styles.skip} testID="tour-tip-skip" />
      </View>
      <SkipSheet visible={asking} onSkip={() => { skipTour(); closeTip(id); }} onClose={() => setAsking(false)} />
    </Animated.View>
  );
}

/** What Skip asks once, on a tip and on Roman's pages (TourStory). */
export function SkipSheet({ visible, onSkip, onClose }: { visible: boolean; onSkip: () => void; onClose: () => void }): React.ReactElement {
  return (
    <StyleCSheet
      visible={visible}
      icon="compass-outline"
      title="Skip the tips?"
      body="They will not come back on their own. You can see them again in Settings."
      action="Skip tips"
      onAction={onSkip}
      link="Keep going"
      onClose={onClose}
    />
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.card, borderWidth: 1, padding: 16 },
  from: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  name: { ...typography.eyebrow, flexShrink: 1 },
  line: { ...typography.body, lineHeight: 22, marginTop: 10 },
  foot: { flexDirection: 'row-reverse', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', columnGap: 12, marginTop: 10 },
  gotIt: { minHeight: layout.touchMin },
  skip: { marginLeft: -4 }, // the link's own side space: its word begins where the sentence does
});
